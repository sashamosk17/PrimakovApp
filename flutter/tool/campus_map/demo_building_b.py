"""Корпус B (8–11 классы) для демо-пакета: блоки вокруг атриума.

Откуда что взято: состав блоков и номера кабинетов — с указателя в самом корпусе; связи блоков, лестницы, входы и
переход в корпус A — с опубликованных архитекторами планов 1 и 2 этажей. Размеры помещений упрощены до рядов,
это не обмер. Контуры блоков совпадают с картой территории (assets/campus/campus_map.json).
"""
from indoor_builder import C, L, LIFT, O, S, STAFF, STAIRS, W, WC, Floor, export_spaces, floor_json, quad, rect_points, with_letter

CODE = 'DEMO-3'
BLOCKS = [('green', 'Зелёный блок', 'Green wing', 'green'),
          ('blue', 'Синий блок', 'Blue wing', 'blue'), ('red', 'Красный блок', 'Red wing', 'red'),
          ('yellow', 'Жёлтый блок', 'Yellow wing', 'yellow'), ('arts', 'Многоцветный блок', 'Multicoloured wing', 'violet')]

# Длина фасада к атриуму, глубина, углы: два на фасаде, затем два дальних
SHAPES = {
    'lobby': (16, 32, (-53.2, -23), (-61.2, -9), (-89, -25), (-80, -39)),
    'green': (33, 19.5, (-55.2, -4.6), (-48, 27.6), (-66.4, 31), (-74.4, .4)),
    'blue': (39, 19, (-45.3, 28.4), (-11.5, 48), (-21.2, 64.6), (-55, 44.6)),
    'red': (25, 26.5, (-18.4, -5.6), (-12.2, 18.6), (13.6, 12.6), (8, -12)),
    'yellow': (14, 57, (-25.6, 15.4), (-33, 27.2), (16, 56), (23.6, 44)),
    'arts': (29, 20, (-31.8, -28.4), (-6.4, -14), (4.7, -31), (-20.5, -46)),
    'stage': (21.5, 24, (-52, -18.2), (-31.2, -23.6), (-37.4, -47), (-57.4, -42)),
}
# Граница корпуса B и тамбура спортивного блока поперёк галереи
SPORTS_GATE = ((-8, 41.9), (-11.5, 48))
ATRIUM = [(-61.2, -9), (-53.2, -23), (-52, -18.2), (-31.2, -23.6), (-31.8, -28.4), (-6.4, -14), (-5, -8.85), (-18.4, -5.6), (-12.2, 18.6),
          (-12.2, 23.19), (-25.6, 15.4), (-33, 27.2), SPORTS_GATE[0], SPORTS_GATE[1], (-45.3, 28.4), (-48, 27.6), (-55.2, -4.6)]


def middle(a, b):
    return (round((a[0] + b[0]) / 2, 2), round((a[1] + b[1]) / 2, 2))


class Level:
    """Этаж корпуса: блоки, а между ними — пространства в координатах территории."""
    building = CODE

    def __init__(self, level):
        self.level = level
        self.parts, self.spaces, self.outlines, self.nodes, self.edges = [], [], [], [], []

    def part(self, name):
        length, depth, *corners = SHAPES[name]
        f = Floor(CODE, self.level, rect_points((0, 0, length, depth)), to=quad(length, depth, *corners), part=name)
        self.parts.append(f)
        return f

    def space(self, key, kind, polygon, doors=(), name=None, block=None, **extra):
        self.spaces.append({'key': f'{self.level}-{key}', 'type': kind, 'polygon': [list(p) for p in polygon],
                            **({'name': {'ru': name[0], 'en': name[1]}} if name else {}), **({'block': block} if block else {}),
                            'doors': [[*a, *b] for a, b in doors], **extra})
        return f'{self.level}-{key}'

    def node(self, id, at, space=None):
        self.nodes.append((f'b{self.level}-{id}', list(at), space))

    def way(self, *ids):
        """Проход через узлы по порядку."""
        self.edges += [(f'b{self.level}-{a}', f'b{self.level}-{b}') for a, b in zip(ids, ids[1:])]

    def port(self, f, id, a, b):
        """Проём в стене блока от [a] до [b] и узел в нём."""
        f.ports.append((f'b{self.level}-{id}', middle(a, b)))
        return f.to(*a), f.to(*b)

    def link(self, id, first, a, second, b):
        """Галерея между двумя блоками; стороны перечислены так, что первая точка смотрит на первую."""
        pa, pb = self.port(first, f'{id}-1', *a), self.port(second, f'{id}-2', *b)
        ring = [pa[0], pa[1], pb[1], pb[0]]
        self.outlines.append(ring)
        self.space(id, 'corridor', ring, doors=[pa, pb])
        self.way(f'{id}-1', f'{id}-2')

    def add_to(self, graph):
        for f in self.parts:
            graph.floor(f)
        for id, at, space in self.nodes:
            graph.node(id, at, self, space)
        for a, b in self.edges:
            graph.edge(a, b)

    def export(self):
        blocks = [s for f in self.parts for s in export_spaces(f)]
        outline = [*([[*map(list, ring)] for ring in self.outlines]), *([f.to(*p) for p in f.outline] for f in self.parts)]
        # Атриум первым: то, что стоит внутри него, рисуется поверх
        return floor_json(self.level, outline, [], with_letter([*self.spaces, *blocks], 'B', 'В'))


def rooms(kind, first, last, weight=1):
    return [(kind, weight, {'number': str(n)}) for n in range(first, last + 1)]


def science(f, block, row):
    """Коридор вдоль атриума, ядро с лестницами и зоной отдыха, второй коридор и ряд кабинетов по наружной стене."""
    length, depth = f.outline[2]
    mid = length / 2
    f.add('hall', 'corridor', (0, 0, length, 3), block=block)
    f.row('u', 0, 12, 3, 9, [(S, 4.5, {'key': 'stairs-1', 'name': STAIRS}), (W, 4.5, {'key': 'wc-1', **WC}), ('lift', 3, {'key': 'lift', 'name': LIFT})], block)
    f.row('u', length - 9, length, 3, 9, [(W, 4.5, {'key': 'wc-2', **WC}), (S, 4.5, {'key': 'stairs-2', 'name': STAIRS})], block)
    f.add('lounge', 'common', (12, 3, length - 9, 9), block=block, name=('Рекреация', 'Lounge'), open=True,
          doors=[(mid - 2, 3, mid + 2, 3), (mid - 2, 9, mid + 2, 9)])
    f.add('inner', 'corridor', (0, 9, length, 11.5), block=block)
    f.row('u', 0, length, 11.5, depth, row, block)
    f.line((0, 1.5), (length, 1.5))
    f.line((mid, 1.5), (mid, 6))  # точка маршрута «Рекреация»
    f.line((mid, 6), (mid, 10.2))
    f.line((1, 10.2), (length - 1, 10.2))


def red(f, back, halls):
    """Лектории между коридорами, кабинеты в глубине, лестница и лифт сбоку."""
    f.add('hall', 'corridor', (0, 0, 25, 3.2), block='red', doors=[(4.6, 3.2, 6.9, 3.2)])
    f.add('side', 'corridor', (4.5, 3.2, 7, 14.5), block='red', doors=[(4.6, 14.5, 6.9, 14.5)])
    f.add('back', 'corridor', (0, 14.5, 25, 17.5), block='red')
    f.row('v', 3.2, 14.5, 4.5, 0, [(S, 5, {'key': 'stairs-1', 'name': STAIRS}), ('lift', 2.6, {'key': 'lift', 'name': LIFT}), (W, 3.7, {'key': 'wc', **WC})], 'red')
    f.row('u', 7, 25, 3.2, 14.5, halls, 'red')
    f.row('u', 0, 25, 17.5, 26.5, back, 'red')
    f.line((0, 1.5), (25, 1.5))
    f.line((5.75, 1.5), (5.75, 16))
    f.line((1, 16), (24, 16))


def arts(f, left, right):
    """Коридор вдоль атриума и второй, поперёк, между залами."""
    f.add('hall', 'corridor', (0, 0, 29, 3), block='arts', doors=[(13.2, 3, 15.8, 3)])
    f.add('wing', 'corridor', (13, 3, 16, 20), block='arts')
    f.row('u', 0, 13, 3, 9, [(S, 5, {'key': 'stairs-1', 'name': STAIRS}), ('lift', 3, {'key': 'lift', 'name': LIFT}), (W, 5, {'key': 'wc', **WC})], 'arts')
    f.row('v', 9, 20, 13, 0, left, 'arts')
    f.row('v', 3, 20, 16, 29, right, 'arts')
    f.line((0, 1.5), (29, 1.5))
    f.line((14.5, 1.5), (14.5, 19))


LOBBY_SHAFTS = [(0, 8, 4.5, 14), (0, 14, 3, 17)]


def lobby(f):
    f.add('stairs-1', S, LOBBY_SHAFTS[0], name=STAIRS, doors=[(4.5, 10, 4.5, 12)])
    f.add('lift', 'lift', LOBBY_SHAFTS[1], name=LIFT, doors=[(3, 14.7, 3, 16.3)])


def blocks(level):
    """Блоки, одинаковые на всех этажах по устройству; кабинеты — по указателю."""
    green, blue = level.part('green'), level.part('blue')
    n = level.level * 100
    if n == 300:
        science(green, 'green', rooms(O, 310, 319))
        science(blue, 'blue', rooms(O, 320, 326))
    else:
        science(green, 'green', rooms(C, n + 10, n + 15))
        # По краям синего блока — большие кабинеты: на плане они отмечены как лаборатории
        science(blue, 'blue', [*rooms(L, n + 20, n + 20, 1.6), *rooms(C, n + 21, n + 24), *rooms(L, n + 25, n + 25, 1.6)])
    art = level.part('arts')
    if n == 100:
        hall = {'keywords': ['танцы', 'хореография', 'dance']}
        name = ('Хореографический зал', 'Dance hall')
        arts(art, rooms(C, 152, 152), [('hall', 1, {'number': '150', 'name': name, **hall}), ('hall', 1, {'number': '151', 'name': name, **hall})])
    elif n == 200:
        arts(art, rooms(C, 250, 251), rooms(C, 252, 253))
    else:
        name = {'name': ('Арт-мастерская', 'Art workshop'), 'keywords': ['рисование', 'живопись', 'искусство']}
        arts(art, [(k, w, {**o, **name}) for k, w, o in rooms(L, 350, 351)], rooms(C, 352, 354))
    return green, blue, art


def first():
    f = Level(1)
    f.outlines.append(ATRIUM)
    amphitheatre = [(-47, -12.5), (-30, -16), (-26, -13), (-25, -4), (-30, 1), (-43, 2.5), (-48, -4)]
    library = [(-42, 8), (-34, 6.5), (-32, 11), (-36, 15), (-42, 14.5)]
    cafe = [(-26, 6), (-20, 8), (-19, 13), (-25, 12)]
    atrium = f.space('atrium', 'common', ATRIUM, name=('Атриум', 'Atrium'), keywords=['холл', 'форум', 'большой зал'], holes=[[*map(list, r)] for r in (amphitheatre, library, cafe)])
    green, blue, art = blocks(f)
    redb, entry, stage = f.part('red'), f.part('lobby'), f.part('stage')
    lecture = ('Большой лекционный зал', 'Main lecture hall')
    red(redb, rooms(C, 140, 145), [('hall', 1, {'key': 'lecture', 'name': lecture, 'keywords': ['лекторий', 'актовый зал', 'лекция']})])

    # Что стоит в самом атриуме, и сцена со столовой, открытые в него
    def place(key, kind, ring, side, name, centre, **extra):
        f.space(key, kind, ring, doors=[side], name=name, **extra)
        f.node(key, centre, f'1-{key}')
        f.node(f'{key}-door', middle(*side))
        f.way(key, f'{key}-door')

    place('amphitheatre', 'hall', amphitheatre, ((-43, 2.5), (-30, 1)), ('Амфитеатр', 'Amphitheatre'), (-36.5, -6), keywords=['форум', 'лестница'])
    place('library', 'library', library, ((-42, 8), (-34, 6.5)), ('Библиотека', 'Library'), (-37.5, 11), keywords=['книги', 'читальный зал'])
    place('cafe', 'canteen', cafe, ((-26, 6), (-25, 12)), ('Кафе', 'Cafe'), (-22.5, 9.8), keywords=['буфет', 'еда'])

    food = f.part('yellow')
    food.add('canteen', 'canteen', (0, 0, 14, 38), name=('Столовая', 'Cafeteria'), block='yellow', open=True, keywords=['еда', 'обед', 'обеденный зал'])
    food.add('kitchen', 'service', (0, 38, 14, 57), name=('Кухня', 'Kitchen'), block='yellow', open=True, **STAFF)
    food.line((7, 0), (7, 34))
    stage.add('stage', 'hall', (0, 0, 21.5, 16), name=('Сцена', 'Stage'), open=True, keywords=['театр', 'концерт'])
    stage.add('backstage', 'service', (0, 16, 21.5, 24), name=('Гримёрные', 'Dressing rooms'), open=True, **STAFF)
    stage.line((10.75, 0), (10.75, 12))
    entry.add('entrance', 'entrance', (0, 0, 16, 32), name=('Вестибюль', 'Lobby'), open=True, keywords=['холл', 'фойе', 'вход'], holes=LOBBY_SHAFTS,
              doors=[(6.5, 32, 9.5, 32)])
    lobby(entry)
    entry.line((8, 0), (8, 32))

    # Проёмы блоков в атриум
    gates = [('lobby', entry, (4, 0), (12, 0)), ('green', green, (14, 0), (19, 0)), ('blue', blue, (17, 0), (22, 0)), ('red', redb, (4, 0), (7.5, 0)),
             ('yellow', food, (3.5, 0), (10.5, 0)), ('stage', stage, (6, 0), (15.5, 0)), ('arts', art, (13, 0), (16, 0))]
    opened = [f.port(part, f'{id}-gate', a, b) for id, part, a, b in gates]

    # Проходы по атриуму обходят амфитеатр, библиотеку и кафе
    for id, at in {'a-lobby': (-53.5, -12.5), 'a-stage': (-40.5, -17), 'a-arts': (-23, -18), 'a-red': (-20.5, -4), 'a-red-2': (-19.5, 1.5), 'a-mid': (-29, 3.8),
                   'a-food': (-28.5, 14), 'a-south': (-37, 19), 'a-green': (-47.5, 11), 'a-west': (-49.5, 4.8), 'a-corner': (-40, 23.5), 'g-1': (-39.5, 27.6), 'g-2': (-27.5, 34.5), 'g-3': (-11.5, 44.1)}.items():
        # Точка маршрута «Атриум» — его середина
        f.node(id, at, atrium if id == 'a-mid' else None)
    f.way('lobby-gate', 'a-lobby', 'a-stage', 'a-arts', 'a-red', 'a-red-2', 'red-gate')
    f.way('a-stage', 'stage-gate')
    f.way('a-arts', 'arts-gate')
    f.way('a-red-2', 'a-mid', 'a-food', 'a-south', 'a-green', 'a-west', 'a-lobby')
    f.way('a-mid', 'a-west')
    f.way('a-west', 'green-gate')
    f.way('a-food', 'yellow-gate')
    f.way('a-south', 'a-corner', 'g-1', 'g-2', 'g-3', 'sports')
    f.way('g-2', 'blue-gate')
    for gap in ('amphitheatre-door', 'library-door', 'cafe-door'):
        f.way('a-mid', gap)
    f.node('sports', middle(*SPORTS_GATE))

    # Крытый переход: от торца корпуса A до тамбура между сценой и блоком искусства
    ring = [(-33.93, -52.54), (-29.23, -49.76), (-20.5, -46), (-31.8, -28.4), (-32.4, -28.6), (-37.4, -47)]
    f.outlines.append(ring)
    wall = f.port(art, 'to-arts', (0, .5), (0, 2.5))
    f.space('passage-a', 'corridor', ring, doors=[((-31.4, -51.04), (-29.67, -50.02)), wall], block='arts')
    f.node('to-a', (-30.54, -50.53))
    f.node('to-a-1', (-31.7, -31.6))
    f.way('to-a', 'to-a-1', 'to-arts')
    f.spaces[0]['doors'] = [[*a, *b] for a, b in [*opened, SPORTS_GATE]]
    entry.ports.append(('b1-main', (8, 32)))
    return f


def second():
    f = Level(2)
    green, blue, art = blocks(f)
    redb, entry, food = f.part('red'), f.part('lobby'), f.part('yellow')
    lecture = ('Лекторий', 'Lecture hall')
    red(redb, rooms(C, 242, 247), [('hall', 1, {'number': '240', 'name': lecture}), ('hall', 1, {'number': '241', 'name': lecture})])

    # Над вестибюлем — неполный этаж
    entry.outline = rect_points((0, 0, 16, 20))
    entry.add('cafe', 'canteen', (0, 0, 16, 20), name=('Гостиная и кафе', 'Lounge and cafe'), open=True, holes=LOBBY_SHAFTS, keywords=['буфет', 'еда', 'отдых'])
    lobby(entry)
    entry.line((8, 1.5), (8, 16))
    entry.line((8, 1.5), (16, 1.5))

    food.add('hall', 'corridor', (0, 0, 14, 3), block='yellow', doors=[(10.8, 3, 13.7, 3)])
    food.add('side', 'corridor', (10.5, 3, 14, 9), block='yellow')
    food.row('u', 0, 10.5, 3, 9, rooms(O, 230, 231), 'yellow')
    food.add('canteen', 'canteen', (0, 9, 14, 38), name=('Столовая, второй ярус', 'Cafeteria, upper level'), block='yellow', keywords=['еда', 'обед'], doors=[(11.3, 9, 13.2, 9)])
    food.add('kitchen', 'service', (0, 38, 14, 57), name=('Кухня', 'Kitchen'), block='yellow', open=True, **STAFF)
    food.line((0, 1.5), (14, 1.5))
    food.line((12.25, 1.5), (12.25, 8))

    # Галереи второго уровня опоясывают атриум
    f.link('g-arts-red', art, ((22.3, 0), (24.7, 0)), redb, ((0, .5), (0, 2.5)))
    f.link('g-red-yellow', redb, ((21.5, 0), (24.5, 0)), food, ((0, .3), (0, 2.7)))
    f.link('g-yellow-blue', food, ((14, .4), (14, 2.6)), blue, ((10.6, 0), (12.8, 0)))
    f.link('g-blue-green', blue, ((0, .5), (0, 2.5)), green, ((33, .5), (33, 2.5)))
    f.link('g-green-lobby', green, ((0, .5), (0, 2.5)), entry, ((16, .4), (16, 2.6)))

    # К спортивному блоку
    wall = f.port(blue, 'to-sports', (35.2, 0), (37.8, 0))
    side = f.parts[1].to(33.2, 0)
    ring = [side, (-12.33, 39.35), SPORTS_GATE[0], SPORTS_GATE[1]]
    f.outlines.append(ring)
    f.space('g-sports', 'corridor', ring, doors=[wall, SPORTS_GATE])
    f.node('sports', middle(*SPORTS_GATE))
    f.node('g-sports', (-12.3, 43.7))
    f.way('to-sports', 'g-sports', 'sports')
    return f


def third():
    """Галерей на третьем этаже на планах нет: из блока в блок переходят этажом ниже."""
    f = Level(3)
    blocks(f)
    return f


# Лестницы и лифты по блокам: до какого этажа доходят
SHAFTS = [('green', 'stairs-1', 3), ('green', 'stairs-2', 3), ('green', 'lift', 3), ('blue', 'stairs-1', 3), ('blue', 'stairs-2', 3), ('blue', 'lift', 3),
          ('arts', 'stairs-1', 3), ('arts', 'lift', 3), ('red', 'stairs-1', 2), ('red', 'lift', 2), ('lobby', 'stairs-1', 2), ('lobby', 'lift', 2)]


def add_building_b(graph):
    levels = [first(), second(), third()]
    for level in levels:
        level.add_to(graph)
    for block, shaft, last in SHAFTS:
        for n in range(1, last):
            a, b = (f'{CODE.lower()}-{k}-{block}-{k}-{block}-{shaft}' for k in (n, n + 1))
            graph.edge(a, b, 'lift' if shaft == 'lift' else 'stairs')
    return [level.export() for level in levels]
