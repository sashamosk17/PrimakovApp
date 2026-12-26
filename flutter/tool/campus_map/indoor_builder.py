"""Построение планов этажей: помещения рядами вдоль проходов и граф по осям проходов. Формат — docs/campus_indoor.md."""
import math

ANGLE = math.radians(30.6)  # общая ось корпуса A и спортивного блока


def world(u, v):
    c, s = math.cos(ANGLE), math.sin(ANGLE)
    return [round(u * c - v * s, 2), round(u * s + v * c, 2)]


def quad(length, depth, p00, p10, p11, p01):
    """Координаты блока, чьи стены не строго прямоугольны: u — вдоль фасада p00–p10, v — вглубь."""
    def to(u, v):
        a, b = u / length, v / depth
        return [round((1 - a) * (1 - b) * p00[i] + a * (1 - b) * p10[i] + a * b * p11[i] + (1 - a) * b * p01[i], 2) for i in (0, 1)]
    return to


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
    """Этаж корпуса или его часть — блок в собственных координатах [to]."""

    def __init__(self, building, level, outline, holes=(), to=world, part=''):
        self.building, self.level = building, level
        self.to, self.part = to, part
        self.outline, self.holes = outline, list(holes)
        self.spaces, self.lines, self.ports = [], [], []
        self.count, self.used = 0, {}

    def add(self, key, kind, rect, *, name=None, doors=(), block=None, holes=(), number=None, **extra):
        u0, v0, u1, v1 = rect
        # У блоков корпуса B номера и названия задаются явно: они известны из схемы
        if number is None and not self.part and kind not in UNNUMBERED:
            self.count += 1
            number = str(self.level * 100 + self.count)
        if name is None and not self.part and kind in NAMES:
            options = NAMES[kind]
            i = self.used.get(kind, self.level - 1)
            name, self.used[kind] = options[i % len(options)], i + 1
        # Номер в корпусе один, а «лестница» есть на каждом этаже
        self.spaces.append(dict(key=str(number) if number else '-'.join(str(p) for p in (self.level, self.part, key) if p), type=kind, rect=rect, number=number, name=name, block=block,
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
        prefix = '-'.join(p for p in (f.building.lower(), str(f.level), f.part) if p)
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
                ids[p] = self.node(f'{prefix}-c{len(ids) + 1}', f.to(*p), f)
            return ids[p]

        for s in f.spaces:
            if s['type'] == 'corridor' or s['extra'].get('open'):
                continue
            u0, v0, u1, v1 = s['rect']
            center = self.node(f"{prefix}-{s['key']}", f.to((u0 + u1) / 2, (v0 + v1) / 2), f, s['key'])
            for k, d in enumerate(s['doors']):
                mid = (round((d[0] + d[2]) / 2, 2), round((d[1] + d[3]) / 2, 2))
                best = min(((math.dist(mid, q), i, q) for i, l in enumerate(f.lines) if (q := on_line(l, mid))), default=None)
                assert best and best[0] < 14, (f.building, f.level, s['key'], best)
                _, i, q = best
                q = (round(q[0], 2), round(q[1], 2))
                on_axis[i].add(q)
                door = self.node(f"{prefix}-{s['key']}-door{k or ''}", f.to(*mid), f)
                self.edge(center, door)
                self.edge(door, axis_node(q))
        for name, p in f.ports:
            i, q = min(((i, on_line(l, p)) for i, l in enumerate(f.lines) if on_line(l, p)), key=lambda x: math.dist(p, x[1]))
            on_axis[i].add(q)
            self.node(name, f.to(*p), f)
            if q != p:
                self.edge(axis_node(q), name)
            else:
                ids[(round(p[0], 2), round(p[1], 2))] = name
        # Открытый холл — тоже точка маршрута: ею служит ближайший к середине узел прохода
        for s in f.spaces:
            if s['extra'].get('open') and s['name']:
                u0, v0, u1, v1 = s['rect']
                inside = [p for p in set().union(*on_axis) if u0 < p[0] < u1 and v0 < p[1] < v1]
                if not inside:
                    assert s['extra'].get('access') == 'staff', s['key']  # закрытая часть: маршрутов в неё нет
                    continue
                nearest = min(inside, key=lambda p: (math.dist(p, ((u0 + u1) / 2, (v0 + v1) / 2)), p))
                axis_node(nearest)
                next(n for n in self.nodes if n['id'] == ids[(round(nearest[0], 2), round(nearest[1], 2))])['space'] = s['key']
        for points in on_axis:
            chain = sorted({(round(u, 2), round(v, 2)) for u, v in points})
            for a, b in zip(chain, chain[1:]):
                self.edge(axis_node(a), axis_node(b))


def export_spaces(f):
    spaces = []
    for s in f.spaces:
        extra = {k: v for k, v in s['extra'].items() if k != 'open'}
        out = {'key': s['key'], 'type': s['type'], 'polygon': [f.to(*p) for p in rect_points(s['rect'])]}
        if s['holes']:
            out['holes'] = [[f.to(*p) for p in rect_points(h)] for h in s['holes']]
        if s['number']:
            out['number'] = s['number']
        if s['name']:
            out['name'] = {'ru': s['name'][0], 'en': s['name'][1]}
        if s['block']:
            out['block'] = s['block']
        out['doors'] = [f.to(*d[:2]) + f.to(*d[2:]) for d in s['doors']]
        spaces.append(out | extra)
    return spaces


def with_letter(spaces, latin, cyrillic):
    """Кабинет ищут и так, как он подписан на стене: «B120», с латинской или русской буквой."""
    for s in spaces:
        if 'number' in s:
            s['keywords'] = [*s.get('keywords', []), latin + s['number'], cyrillic + s['number']]
    return spaces


def floor_json(level, outline, holes, spaces):
    return {'level': level, 'name': {'ru': str(level), 'en': str(level)}, 'outline': outline, 'holes': holes, 'spaces': spaces}


def export(f):
    return floor_json(f.level, [[f.to(*p) for p in f.outline]], [[f.to(*p) for p in rect_points(h)] for h in f.holes], export_spaces(f))


W, L, C, S, O = 'wc', 'lab', 'classroom', 'stairs', 'office'
STAIRS = ('Лестница', 'Stairs')
LIFT = ('Лифт', 'Lift')
STAFF = {'access': 'staff'}
WC = {'keywords': ['туалет', 'wc']}
