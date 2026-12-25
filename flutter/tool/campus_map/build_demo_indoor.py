"""Демонстрационные планы этажей: вымышленные помещения внутри двух контуров на карте.

Настоящая планировка гимназии здесь НЕ используется и не угадывается: коридоры и кабинеты расставлены по сетке,
названия и номера придуманы. Формат описан в docs/campus_indoor.md. Запуск из папки flutter/:
    py -X utf8 tool/campus_map/build_demo_indoor.py
"""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'backend/src/infrastructure/database/demo/demoIndoor.json'
ANGLE = math.radians(30.6)  # общая ось обоих контуров


def world(u, v):
    c, s = math.cos(ANGLE), math.sin(ANGLE)
    return [round(u * c - v * s, 2), round(u * s + v * c, 2)]


NAMES = {
    'classroom': [('Кабинет языков', 'Language room'), ('Кабинет истории', 'History room'), ('Кабинет математики', 'Maths room'),
                  ('Кабинет литературы', 'Literature room'), ('Кабинет географии', 'Geography room')],
    'lab': [('Лаборатория физики', 'Physics lab'), ('Лаборатория химии', 'Chemistry lab'), ('Мастерская', 'Workshop')],
    'common': [('Зона отдыха', 'Lounge')],
    'office': [('Учительская', 'Staff room')],
    'medical': [('Медпункт', 'First aid')],
    'wc': [('Туалет', 'Toilet')],
}
UNNUMBERED = {'wc', 'common', 'stairs', 'lift', 'corridor', 'entrance', 'service'}


class Floor:
    def __init__(self, building, level, outline, holes=()):
        self.building, self.level = building, level
        self.outline, self.holes = outline, list(holes)
        self.spaces, self.lines, self.ports = [], [], []
        self.count, self.used = 0, {}

    def add(self, key, kind, rect, *, name=None, doors=(), block=None, holes=(), number=None, **extra):
        u0, v0, u1, v1 = rect
        if number is None and kind not in UNNUMBERED:
            self.count += 1
            number = str(self.level * 100 + self.count)
        if name is None and kind in NAMES:
            options = NAMES[kind]
            i = self.used.get(kind, self.level - 1)
            name, self.used[kind] = options[i % len(options)], i + 1
        # Номер в корпусе один, а «лестница» есть на каждом этаже
        self.spaces.append(dict(key=str(number) if number else f'{self.level}-{key}', type=kind, rect=rect, number=number, name=name, block=block,
                                doors=list(doors), holes=list(holes), extra=extra))
        return self.spaces[-1]

    def line(self, a, b):
        """Ось прохода: к ней выходят двери."""
        self.lines.append((a, b))

    def row(self, axis, start, end, wall, back, specs, block):
        """Ряд помещений вдоль коридора; [wall] — стена с дверями, [back] — противоположная."""
        total = sum(s[1] for s in specs)
        at = start
        for spec in specs:
            kind, weight, *rest = spec
            to = at + (end - at if spec is specs[-1] else (end - start) * weight / total)
            to = round(to, 2)
            lo, hi = sorted((wall, back))
            rect = (at, lo, to, hi) if axis == 'u' else (lo, at, hi, to)
            mid, half = (at + to) / 2, .9 if kind in ('stairs', 'lift') else .65
            if to - at > 9:
                mid = at + 2.2  # длинному залу дверь ближе к углу
            door = (mid - half, wall, mid + half, wall) if axis == 'u' else (wall, mid - half, wall, mid + half)
            options = dict(rest[0]) if rest else {}
            key = options.pop('key', None)
            self.add(key, kind, rect, doors=[door], block=block, **options)
            at = to


def rect_points(r):
    u0, v0, u1, v1 = r
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def on_line(line, p):
    """Проекция двери на ось, если дверь смотрит прямо на неё."""
    (au, av), (bu, bv) = line
    if au == bu:
        return (au, p[1]) if min(av, bv) - 1e-6 <= p[1] <= max(av, bv) + 1e-6 else None
    return (p[0], av) if min(au, bu) - 1e-6 <= p[0] <= max(au, bu) + 1e-6 else None


class Graph:
    def __init__(self):
        self.nodes, self.edges = [], []

    def place(self, id, kind, ru, en):
        next(n for n in self.nodes if n['id'] == id)['place'] = {'kind': kind, 'name': {'ru': ru, 'en': en}}

    def node(self, id, at, floor=None, space=None):
        n = {'id': id, 'at': at}
        if floor is not None:
            n |= {'building': floor.building, 'level': floor.level}
        if space:
            n['space'] = space
        self.nodes.append(n)
        return id

    def edge(self, a, b, kind='walk', closed=False):
        e = {'a': a, 'b': b, 'kind': kind}
        if closed:
            e['closed'] = True
        self.edges.append(e)

    def floor(self, f):
        prefix = f'{f.building.lower()}-{f.level}'
        on_axis = [set() for _ in f.lines]
        for i, line in enumerate(f.lines):
            on_axis[i] |= {line[0], line[1]}
            for j, other in enumerate(f.lines):
                if i == j:
                    continue
                for a, b in ((line, other), (other, line)):
                    if a[0][0] == a[1][0] and b[0][1] == b[1][1]:  # вертикаль × горизонталь
                        p = (a[0][0], b[0][1])
                        if on_line(a, p) and on_line(b, p):
                            on_axis[i].add(p)
        ids = {}

        def axis_node(p):
            p = (round(p[0], 2), round(p[1], 2))
            if p not in ids:
                ids[p] = self.node(f'{prefix}-c{len(ids) + 1}', world(*p), f)
            return ids[p]

        for s in f.spaces:
            if s['type'] == 'corridor' or s['extra'].get('open'):
                continue
            u0, v0, u1, v1 = s['rect']
            center = self.node(f"{prefix}-{s['key']}", world((u0 + u1) / 2, (v0 + v1) / 2), f, s['key'])
            for k, d in enumerate(s['doors']):
                mid = (round((d[0] + d[2]) / 2, 2), round((d[1] + d[3]) / 2, 2))
                best = min(((math.dist(mid, q), i, q) for i, l in enumerate(f.lines) if (q := on_line(l, mid))), default=None)
                assert best and best[0] < 14, (f.building, f.level, s['key'], best)
                _, i, q = best
                q = (round(q[0], 2), round(q[1], 2))
                on_axis[i].add(q)
                door = self.node(f"{prefix}-{s['key']}-door{k or ''}", world(*mid), f)
                self.edge(center, door)
                self.edge(door, axis_node(q))
        for name, p in f.ports:
            i, q = min(((i, on_line(l, p)) for i, l in enumerate(f.lines) if on_line(l, p)), key=lambda x: math.dist(p, x[1]))
            on_axis[i].add(q)
            self.node(name, world(*p), f)
            if q != p:
                self.edge(axis_node(q), name)
            else:
                ids[(round(p[0], 2), round(p[1], 2))] = name
        # Открытый холл — тоже точка маршрута: ею служит ближайший к середине узел прохода
        for s in f.spaces:
            if s['extra'].get('open') and s['name']:
                u0, v0, u1, v1 = s['rect']
                inside = [p for p in set().union(*on_axis) if u0 < p[0] < u1 and v0 < p[1] < v1]
                nearest = min(inside, key=lambda p: (math.dist(p, ((u0 + u1) / 2, (v0 + v1) / 2)), p))
                axis_node(nearest)
                next(n for n in self.nodes if n['id'] == ids[(round(nearest[0], 2), round(nearest[1], 2))])['space'] = s['key']
        for points in on_axis:
            chain = sorted({(round(u, 2), round(v, 2)) for u, v in points})
            for a, b in zip(chain, chain[1:]):
                self.edge(axis_node(a), axis_node(b))


def export(f):
    spaces = []
    for s in f.spaces:
        extra = {k: v for k, v in s['extra'].items() if k != 'open'}
        out = {'key': s['key'], 'type': s['type'], 'polygon': [world(*p) for p in rect_points(s['rect'])]}
        if s['holes']:
            out['holes'] = [[world(*p) for p in rect_points(h)] for h in s['holes']]
        if s['number']:
            out['number'] = s['number']
        if s['name']:
            out['name'] = {'ru': s['name'][0], 'en': s['name'][1]}
        if s['block']:
            out['block'] = s['block']
        out['doors'] = [world(*d[:2]) + world(*d[2:]) for d in s['doors']]
        spaces.append(out | extra)
    return {'level': f.level, 'name': {'ru': str(f.level), 'en': str(f.level)}, 'outline': [[world(*p) for p in f.outline]],
            'holes': [[world(*p) for p in rect_points(h)] for h in f.holes], 'spaces': spaces}


W, L, C, S, O = 'wc', 'lab', 'classroom', 'stairs', 'office'
STAIRS = ('Лестница', 'Stairs')
LIFT = ('Лифт', 'Lift')
STAFF = {'access': 'staff'}


def school(level):
    """Корпус 1: блоки А (жёлтый), Б (красный), В (синий), Г (зелёный)."""
    outline = [(-109, -128), (-50.5, -128), (-50.5, -153), (-15, -153), (-15, -47), (-50.5, -47), (-50.5, -28), (-63, -28),
               (-63, -88), (-93, -88), (-93, -29), (-113, -29), (-113, -104), (-50.5, -104), (-50.5, -110), (-109, -110)]
    if level == 3:
        outline = [(-113, -104), (-50.5, -104), (-50.5, -28), (-63, -28), (-63, -88), (-93, -88), (-93, -47), (-113, -47)]
    yard, gallery = (-39, -138, -27, -121), (-45, -106, -33, -84)
    f = Floor('DEMO-1', level, outline, [] if level == 3 else [yard, gallery] if level == 2 else [yard])
    bottom = -47 if level == 3 else -29

    # Блок А: перекладина и западное крыло
    f.add('a-hall', 'corridor', (-113, -97.5, -50.5, -94.5), block='A',
          doors=[(-104.5, -94.5, -101.5, -94.5), (-53.5, -94.5, -50.5, -94.5)])
    f.add('a-wing', 'corridor', (-104.5, -94.5, -101.5, bottom), block='A',
          doors=[(-104.5, -94.5, -101.5, -94.5)] + ([(-104, -29, -102, -29)] if level == 1 else []))
    f.line((-112, -96), (-52, -96))
    f.line((-103, -96), (-103, -29 if level == 1 else bottom - 1.5))
    robots = {'name': ('Лаборатория робототехники', 'Robotics lab'), 'keywords': ['роботы', 'информатика', 'программирование'], 'capacity': 16}
    f.row('u', -113, -54, -97.5, -104, [(C, 9), (C, 9), (L, 10), (C, 9), (L if level == 2 else C, 10, robots if level == 2 else {'capacity': 24}), (C, 9)], 'A')
    f.add('lift', 'lift', (-54, -104, -50.5, -97.5), name=LIFT, block='A', doors=[(-53.2, -97.5, -51.3, -97.5)])
    f.add('stairs-1', S, (-101.5, -94.5, -97, -88), name=STAIRS, block='A', doors=[(-100.2, -94.5, -98.4, -94.5)])
    f.row('u', -113, -104.5, -94.5, -88, [(W, 1, {'key': 'wc-a', 'keywords': ['туалет', 'wc']})], 'A')
    f.row('u', -97, -58, -94.5, -88, [(C, 9), (L, 11), (C, 9), (O, 8, {'name': ('Учительская', 'Staff room'), **STAFF})], 'A')
    f.add('stairs-2', S, (-58, -94.5, -53.5, -88), name=STAIRS, block='A', doors=[(-56.7, -94.5, -54.9, -94.5)])
    f.row('v', -88, bottom, -104.5, -113, [(C, 9), (C, 9), (L, 11), (C, 9), (C, 9)] if level < 3 else [(C, 9), (L, 11), (C, 9)], 'A')
    f.row('v', -88, bottom, -101.5, -93, [(C, 9), ('common', 6, {'key': 'lounge-a'}), (C, 9), (C, 9), (L, 11)] if level < 3
          else [(C, 9), ('common', 8, {'key': 'lounge-a'}), (C, 9)], 'A')

    # Блок Б: среднее крыло
    f.add('b-wing', 'corridor', (-53.5, -94.5, -50.5, -28), block='B', doors=[(-53.5, -94.5, -50.5, -94.5)])
    f.line((-52, -96), (-52, -29.5))
    f.row('v', -88, -28, -53.5, -63, [(C, 9), (C, 9), (W, 5, {'key': 'wc-b', 'keywords': ['туалет', 'wc']}), (L, 11), (C, 9), (C, 9, {'closed': True} if level == 2 else {})], 'B')
    if level == 3:
        return f

    # Блок Б: атриум, зал и восточный ряд
    hall = f.add('atrium', 'common', (-50.5, -111, -27.5, -78), number=None, name=('Атриум', 'Atrium'), block='B', open=True, keywords=['холл', 'рекреация'],
                 doors=[(-50.5, -97.5, -50.5, -94.5), (-34.5, -111, -31.5, -111), (-27.5, -98, -27.5, -95)])
    hall['number'] = None
    if level == 2:
        hall['holes'] = [gallery]
    f.spaces[0]['doors'].append((-50.5, -97.5, -50.5, -94.5))
    # Ось атриума обходит проём второго этажа
    f.line((-52, -96), (-48, -96))
    f.line((-48, -108.5), (-48, -81))
    f.line((-48, -108.5), (-30, -108.5))
    f.line((-48, -81), (-30, -81))
    f.line((-30, -108.5), (-30, -81))
    f.line((-30, -96.5), (-26, -96.5))
    f.add('b-east', 'corridor', (-27.5, -111, -24.5, -47), block='B',
          doors=[(-27.5, -98, -27.5, -95)] + ([(-27, -47, -25, -47)] if level == 1 else []))
    f.line((-26, -110), (-26, -47 if level == 1 else -48.5))
    f.row('v', -111, -47, -24.5, -15, [(C, 9), (C, 9), (L, 11), (C, 9), ('medical', 8) if level == 1 else (C, 8), (C, 9), (C, 9)], 'B')
    if level == 1:
        f.row('v', -78, -47, -27.5, -50.5, [('canteen', 18, {'name': ('Кафе', 'Cafe'), 'keywords': ['столовая', 'еда', 'буфет'], 'capacity': 80}),
                                            ('hall', 13, {'name': ('Малый зал', 'Small hall'), 'capacity': 60})], 'B')
    else:
        f.row('v', -78, -47, -27.5, -50.5, [('library', 19, {'name': ('Библиотека', 'Library'), 'keywords': ['книги', 'читальный зал'], 'capacity': 40}),
                                            (L, 12, {'name': ('Медиастудия', 'Media studio')})], 'B')

    # Блок В: кольцо вокруг двора
    f.add('c-ring', 'corridor', (-42, -141, -24, -118), holes=[yard], block='C', doors=[(-42, -121, -42, -118), (-34.5, -118, -31.5, -118)])
    f.add('c-link', 'corridor', (-34.5, -118, -31.5, -111), block='C', doors=[(-34.5, -118, -31.5, -118), (-34.5, -111, -31.5, -111)])
    for a, b in (((-40.5, -139.5), (-25.5, -139.5)), ((-40.5, -119.5), (-25.5, -119.5)), ((-40.5, -139.5), (-40.5, -119.5)), ((-25.5, -139.5), (-25.5, -119.5)),
                 ((-33, -119.5), (-33, -108.5)), ((-108, -119.5), (-40.5, -119.5))):
        f.line(a, b)
    f.row('u', -50.5, -15, -141, -153, [(L, 11), (L, 12), (L, 12)], 'C')
    # Угловые помещения северного ряда шире кольца: дверь ставится там, где она выходит в коридор
    f.spaces[-3]['doors'] = [(-41, -141, -39.7, -141)]
    f.spaces[-1]['doors'] = [(-26.8, -141, -25.5, -141)]
    f.row('v', -141, -121, -42, -50.5, [(C, 9), (C, 11)], 'C')
    f.row('v', -141, -118, -24, -15, [(C, 9), (W, 5, {'key': 'wc-c', 'keywords': ['туалет', 'wc']}), (C, 9)], 'C')
    f.row('u', -50.5, -34.5, -118, -111, [(C, 9), (O, 7, STAFF)], 'C')
    f.add('stairs-3', S, (-31.5, -118, -27, -111), name=STAIRS, block='C', doors=[(-30.2, -118, -28.4, -118)])
    f.add(None, C, (-27, -118, -15, -111), block='C', doors=[(-26.4, -118, -25.1, -118)])

    # Блок Г: северное крыло
    f.add('d-hall', 'corridor', (-109, -121, -42, -118), block='D', doors=[(-42, -121, -42, -118)])
    f.row('u', -109, -50.5, -121, -128, [(C, 9), (C, 9), (L, 11), (C, 9), (C, 9), (C, 9)], 'D')
    f.row('u', -109, -50.5, -118, -110, [(L, 11), (C, 9), (W, 5, {'key': 'wc-d', 'keywords': ['туалет', 'wc']}), (C, 9), (C, 9), ('common', 9, {'key': 'corner', 'name': ('Тихая зона', 'Quiet area')})], 'D')
    if level == 1:
        f.ports += [('demo-1-west', (-103, -29)), ('demo-1-south', (-26, -47))]
    return f


def studio(level):
    """Корпус 2: залы вдоль одного коридора; второй этаж меньше первого."""
    if level == 1:
        f = Floor('DEMO-2', 1, [(32, 46), (68, 46), (68, 133), (32, 133)])
        f.add('entrance', 'entrance', (32, 46, 68, 56), name=('Вестибюль', 'Entrance hall'), open=True, doors=[(49, 46, 51, 46), (32.3, 56, 35, 56)])
        f.add('hall', 'corridor', (32, 56, 35, 133), doors=[(32.3, 56, 35, 56)])
        f.line((33.5, 51), (66, 51))
        f.line((50, 46), (50, 51))
        f.line((33.5, 51), (33.5, 131.5))
        f.row('v', 56, 100, 35, 68, [('sport', 14, {'name': ('Студия движения', 'Movement studio'), 'keywords': ['танцы', 'хореография'], 'capacity': 30}),
                                     ('sport', 30, {'name': ('Большой зал', 'Main hall'), 'keywords': ['спортзал'], 'capacity': 120})], None)
        f.add('stairs', S, (35, 100, 44, 105), name=STAIRS, doors=[(35, 101.6, 35, 103.4)])
        f.add('store', 'service', (44, 100, 68, 105), doors=[(56, 100, 57.3, 100)], access='staff', open=True)
        f.row('v', 105, 133, 35, 68, [(W, 5, {'key': 'wc', 'keywords': ['туалет', 'wc']}), ('sport', 13, {'name': ('Зал настольных игр', 'Games hall'), 'capacity': 24}),
                                      (O, 10, {'name': ('Тренерская', 'Coaches'), **STAFF})], None)
        f.ports.append(('demo-2-main', (50, 46)))
        return f
    f = Floor('DEMO-2', 2, [(32, 46), (68, 46), (68, 70), (35, 70), (35, 100), (44, 100), (44, 105), (32, 105)])
    f.add('hall', 'corridor', (32, 46, 35, 105))
    f.line((33.5, 47.5), (33.5, 103.5))
    f.add('gallery', 'corridor', (35, 57, 68, 60), doors=[(35, 57, 35, 60)])
    f.spaces[0]['doors'].append((35, 57, 35, 60))
    f.line((33.5, 58.5), (66.5, 58.5))
    f.row('u', 35, 68, 57, 46, [(C, 9), (C, 9), (L, 12, {'name': ('Студия звука', 'Sound studio'), 'keywords': ['музыка']})], None)
    f.row('u', 35, 68, 60, 70, [(C, 9), (C, 9), ('common', 12, {'key': 'lounge', 'name': ('Зона отдыха', 'Lounge')})], None)
    f.add('stairs', S, (35, 100, 44, 105), name=STAIRS, doors=[(35, 101.6, 35, 103.4)])
    return f


def main():
    floors = {'DEMO-1': [school(n) for n in (1, 2, 3)], 'DEMO-2': [studio(n) for n in (1, 2)]}
    graph = Graph()
    for group in floors.values():
        for f in group:
            graph.floor(f)
    for key, last in (('stairs-1', 3), ('stairs-2', 3), ('stairs-3', 2), ('lift', 3)):
        for n in range(1, last):
            # Третья лестница «на ремонте»: видно, что маршрут её обходит
            graph.edge(f'demo-1-{n}-{n}-{key}', f'demo-1-{n + 1}-{n + 1}-{key}', 'lift' if key == 'lift' else 'stairs', closed=key == 'stairs-3')
    graph.edge('demo-2-1-1-stairs', 'demo-2-2-2-stairs', 'stairs')

    street = [('yard-1', (3, -47)), ('yard-2', (17, -34)), ('yard-3', (23, -14)), ('yard-4', (27, 12)), ('yard-5', (33, 34)), ('yard-6', (31, 52)), ('yard-7', (22, 61.5))]
    for id, at in street:
        graph.node(id, list(at))
    chain = ['demo-1-south', *(id for id, _ in street), 'demo-2-main']
    for a, b in zip(chain, chain[1:]):
        graph.edge(a, b, 'outdoor')

    # Вход со стороны парковки: где он, сказал заказчик; проходы от него придуманы для демонстрации
    west = [('main', (-88, -34)), ('front-1', (-79, -46)), ('front-2', (-74, -68)), ('front-3', (-60, -50)), ('front-4', (-37, -50.7)),
            ('front-5', (-27, -46.5)), ('front-6', (-20, -48.5)), ('front-7', (-4, -42))]
    for id, at in west:
        graph.node(id, list(at))
    for a, b in (('main', 'front-1'), ('front-1', 'front-2'), ('front-2', 'demo-1-west'), ('front-1', 'front-3'), ('front-3', 'front-4'),
                 ('front-4', 'front-5'), ('front-5', 'front-6'), ('front-6', 'front-7'), ('front-7', 'yard-1')):
        graph.edge(a, b, 'outdoor')
    graph.place('main', 'main_entrance', 'Главный вход', 'Main entrance')
    graph.place('demo-1-west', 'entrance', 'Западный вход', 'West entrance')
    graph.place('demo-1-south', 'entrance', 'Южный вход', 'South entrance')
    graph.place('demo-2-main', 'entrance', 'Вход в зал', 'Hall entrance')

    def building(code, object_id, ru, en, blocks):
        return {'code': code, 'objectId': object_id, 'name': {'ru': ru, 'en': en},
                'blocks': [{'code': c, 'name': {'ru': r, 'en': e}, 'color': color} for c, r, e, color in blocks],
                'floors': [export(f) for f in floors[code]]}

    package = {
        'format': 'primakov-indoor/1', 'package': 'demo', 'title': 'Демонстрационные планы: помещения вымышлены', 'isDemo': True,
        'source': 'flutter/tool/campus_map/build_demo_indoor.py', 'approval': None,
        'buildings': [
            building('DEMO-1', 'school-1-7', 'Демо-корпус 1', 'Demo building 1',
                     [('A', 'Блок А', 'Block A', 'yellow'), ('B', 'Блок Б', 'Block B', 'red'), ('C', 'Блок В', 'Block C', 'blue'), ('D', 'Блок Г', 'Block D', 'green')]),
            building('DEMO-2', 'sports', 'Демо-корпус 2', 'Demo building 2', []),
        ],
        'graph': {'nodes': graph.nodes, 'edges': graph.edges},
    }
    OUT.write_text(json.dumps(package, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    rooms = [s for g in floors.values() for f in g for s in f.spaces]
    print(f'{OUT.name}: помещений {len(rooms)}, с номерами {sum(1 for s in rooms if s["number"])}, узлов {len(graph.nodes)}, рёбер {len(graph.edges)}, {OUT.stat().st_size // 1024} КБ')


if __name__ == '__main__':
    main()
