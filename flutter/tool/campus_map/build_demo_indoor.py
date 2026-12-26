"""Демонстрационный пакет планов: корпуса A и B и спортивный блок, соединённые переходами.

Корпус B — demo_building_b.py. В корпусе A настоящие только контур, входы и переход: номеров на его схеме не разобрать,
поэтому кабинеты расставлены по сетке, а номера и названия придуманы. Планы не обмерены и не утверждены гимназией,
поэтому пакет помечен демонстрационным. Формат описан в docs/campus_indoor.md. Запуск из папки flutter/:
    py -X utf8 tool/campus_map/build_demo_indoor.py
"""
import json
from pathlib import Path

from demo_building_b import BLOCKS, CODE as BUILDING_B, SPORTS_GATE, add_building_b
from indoor_builder import C, L, LIFT, O, S, STAFF, STAIRS, W, WC, Floor, Graph, export, floor_json, export_spaces, with_letter, world

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'backend/src/infrastructure/database/demo/demoIndoor.json'


def school(level):
    """Корпус A (1–7 классы): четыре крыла."""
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
          doors=[(-104.5, -94.5, -101.5, -94.5)] + ([(-113, -97.4, -113, -94.6)] if level == 1 else []))
    f.line((-113 if level == 1 else -112, -96), (-52, -96))
    f.line((-103, -96), (-103, bottom - 1.5))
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
    f.add('b-wing', 'corridor', (-53.5, -94.5, -50.5, -28), block='B', doors=[(-53.5, -94.5, -50.5, -94.5)] + ([(-53, -28, -51, -28)] if level == 1 else []))
    f.line((-52, -96), (-52, -28 if level == 1 else -29.5))
    f.row('v', -88, -28, -53.5, -63, [(C, 9), (C, 9), (W, 5, {'key': 'wc-b', 'keywords': ['туалет', 'wc']}), (L, 11), (C, 9), (C, 9)], 'B')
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
          doors=[(-27.5, -98, -27.5, -95)])
    f.line((-26, -110), (-26, -48.5))
    if level == 1:
        # Зал и бассейн на схеме занимают весь торец крыла
        f.row('v', -111, -78, -24.5, -15, [(C, 9), (L, 11), ('medical', 8)], 'B')
        f.add('pool', 'sport', (-24.5, -78, -15, -47), name=('Бассейн', 'Swimming pool'), block='B', keywords=['плавание'], doors=[(-24.5, -76.5, -24.5, -75)])
        f.add('gym', 'sport', (-50.5, -78, -27.5, -47), name=('Спортивный зал', 'Sports hall'), block='B', keywords=['спортзал', 'физкультура'], doors=[(-27.5, -73, -27.5, -71)])
    else:
        f.row('v', -111, -47, -24.5, -15, [(C, 9), (C, 9), (L, 11), (C, 9), (C, 8), (C, 9), (C, 9)], 'B')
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
    f.row('u', -109, -50.5, -118, -110, [(L, 11), (C, 9), (W, 5, {'key': 'wc-d', 'keywords': ['туалет', 'wc']}), *([('canteen', 18, {'name': ('Столовая', 'Canteen'), 'keywords': ['еда', 'обед', 'буфет'], 'capacity': 80})] if level == 1 else [(C, 9), (C, 9)]),
                                         ('common', 9, {'key': 'corner', 'name': ('Тихая зона', 'Quiet area')})], 'D')
    if level == 1:
        f.ports += [('demo-1-main', (-113, -96)), ('demo-1-passage', (-52, -28))]
    return f


GATE = [list(p) for p in SPORTS_GATE]
# Остеклённый тамбур между корпусом B и залами
VESTIBULE = [GATE[0], [8, 51.3], world(32, 46), world(32, 50), [-12.4, 51.6], GATE[1]]


def sports(level):
    """Спортивный блок: раздевалки и трибуны вдоль коридора, зал, бассейн и малые залы в торце."""
    outline = {1: [(32, 46), (68, 46), (68, 133), (32, 133)],
               2: [(32, 46), (40, 46), (40, 118), (68, 118), (68, 133), (32, 133)],
               3: [(32, 46), (40, 46), (40, 118), (32, 118)]}[level]
    end = 118 if level == 3 else 133
    f = Floor('DEMO-2', level, outline, part='s')
    f.add('hall', 'corridor', (32, 46, 35, end), doors=[(32, 46.4, 32, 49.4)] if level < 3 else [], block='sport')
    f.line((33.5, 47.9), (33.5, end - 1.5))
    if level < 3:
        f.line((32, 47.9), (33.5, 47.9))
        f.ports.append((f's{level}-in', (32, 47.9)))
    f.row('v', 50, 58, 35, 40, [(S, 5, {'key': 'stairs-1', 'name': STAIRS}), ('lift', 3, {'key': 'lift', 'name': LIFT})], None)
    f.add('stairs-2', S, (35, 113, 40, 118), name=STAIRS, doors=[(35, 114.6, 35, 116.4)])
    if level == 1:
        f.add('gym', 'sport', (40, 46, 68, 88), name=('Большой спортивный зал', 'Large sports hall'), keywords=['спортзал', 'физкультура', 'баскетбол', 'волейбол'], doors=[(40, 73.7, 40, 75.3)])
        f.add('pool', 'sport', (40, 88, 68, 118), name=('Бассейн', 'Swimming pool'), keywords=['плавание'], doors=[(40, 95.7, 40, 97.3)])
        for at in (73, 95):
            f.add(f'way-{at}', 'corridor', (35, at, 40, at + 3), doors=[(35, at + .1, 35, at + 2.9)])
            f.line((33.5, at + 1.5), (39, at + 1.5))
        changing = [('Раздевалка', 'Locker room'), {'keywords': ['переодеться']}]
        for a, b in ((58, 73), (76, 95), (98, 113)):
            f.row('v', a, b, 35, 40, [('common', 6, {'key': f'locker-{a}', 'name': changing[0], **changing[1]}), (W, 3, {'key': f'wc-{a}', **WC}),
                                      ('common', 6, {'key': f'locker-{a}-2', 'name': changing[0], **changing[1]})], None)
        f.row('v', 118, 133, 35, 68, [('service', 1, {'key': 'store', **STAFF})], None)
        return f
    if level == 2:
        f.add('gallery', 'corridor', (35, 58, 40, 113), doors=[(35, 84, 35, 87)], block='sport')
        f.add('end', 'corridor', (35, 118, 68, 121), doors=[(35, 118.1, 35, 120.9)], block='sport')
        f.line((33.5, 119.5), (66.5, 119.5))
        f.row('u', 35, 68, 121, 133, [('sport', 1, {'key': 'fitness', 'name': ('Тренажёрный зал', 'Gym'), 'keywords': ['фитнес']}),
                                      ('sport', 1, {'key': 'wrestling', 'name': ('Зал для борьбы', 'Wrestling room')}), ('sport', 1, {'key': 'boxing', 'name': ('Зал для бокса', 'Boxing gym')})], None)
        return f
    f.add('stands', 'common', (35, 58, 40, 113), name=('Трибуны', 'Stands'), keywords=['зрители', 'соревнования'], doors=[(35, 84.6, 35, 86.4)])
    return f


def sports_json(f):
    """К блоку пристроен тамбур: на первом этаже это и вход с улицы."""
    if f.level == 3:
        return export(f)
    doors = [[*GATE[0], *GATE[1]], world(32, 46.4) + world(32, 49.4)]
    space = {'key': f'{f.level}-vestibule', 'type': 'corridor', 'polygon': VESTIBULE, 'doors': doors}
    if f.level == 1:
        space |= {'type': 'entrance', 'name': {'ru': 'Вестибюль спортивного блока', 'en': 'Sports wing lobby'}, 'doors': doors + [[-6.2, 54.94, -4.1, 56.06]]}
    return floor_json(f.level, [VESTIBULE, [world(*p) for p in f.outline]], [], [space, *export_spaces(f)])


def main():
    schools, halls = [school(n) for n in (1, 2, 3)], [sports(n) for n in (1, 2, 3)]
    graph = Graph()
    for f in [*schools, *halls]:
        graph.floor(f)
    building_b = add_building_b(graph)
    for key, last in (('stairs-1', 3), ('stairs-2', 3), ('stairs-3', 2), ('lift', 3)):
        for n in range(1, last):
            graph.edge(f'demo-1-{n}-{n}-{key}', f'demo-1-{n + 1}-{n + 1}-{key}', 'lift' if key == 'lift' else 'stairs')
    for key in ('stairs-1', 'stairs-2', 'lift'):
        for n in (1, 2):
            graph.edge(f'demo-2-{n}-s-{n}-s-{key}', f'demo-2-{n + 1}-s-{n + 1}-s-{key}', 'lift' if key == 'lift' else 'stairs')

    # Переходы: корпус A — тамбур корпуса B, корпус B — спортивный блок на двух этажах
    graph.edge('demo-1-passage', 'b1-to-a', 'passage')
    for n, f in enumerate(halls[:2], 1):
        graph.node(f's{n}-vestibule', [-3.5, 50.3], f, '1-vestibule' if n == 1 else None)
        graph.node(f's{n}-gate', [-8.2, 46.2], f)
        graph.edge(f'b{n}-sports', f's{n}-gate', 'passage')
        graph.edge(f's{n}-gate', f's{n}-vestibule')
        graph.edge(f's{n}-vestibule', f's{n}-in')
    graph.node('sports-entrance', [-5.15, 55.5], halls[0])
    graph.edge('s1-vestibule', 'sports-entrance')

    # Улица: вдоль фасадов, входы — по схеме территории
    street = [('main', (-88, -34)), ('west-1', (-92, -52)), ('west-2', (-88.5, -84)), ('west-3', (-52, -142.5)),
              ('east-1', (-93.5, -26)), ('east-2', (-79.5, 4)), ('east-3', (-71, 34)), ('east-4', (-59, 48)), ('east-5', (-22.5, 70)), ('east-6', (-13.5, 65))]
    for id, at in street:
        graph.node(id, list(at))
    for way in (('b1-main', 'main', 'west-1', 'west-2', 'west-3', 'demo-1-main'), ('main', 'east-1', 'east-2', 'east-3', 'east-4', 'east-5', 'east-6', 'sports-entrance')):
        for a, b in zip(way, way[1:]):
            graph.edge(a, b, 'outdoor')
    graph.place('main', 'main_entrance', 'Главный вход', 'Main entrance')
    graph.place('demo-1-main', 'entrance', 'Вход в корпус A', 'Building A entrance')
    graph.place('sports-entrance', 'entrance', 'Вход в спортивный блок', 'Sports wing entrance')

    def building(code, object_id, ru, en, blocks, floors):
        return {'code': code, 'objectId': object_id, 'name': {'ru': ru, 'en': en},
                'blocks': [{'code': c, 'name': {'ru': r, 'en': e}, 'color': color} for c, r, e, color in blocks], 'floors': floors}

    floors_a = [export(f) for f in schools]
    for f in floors_a:
        with_letter(f['spaces'], 'A', 'А')
    package = {
        'format': 'primakov-indoor/1', 'package': 'demo', 'title': 'Демонстрационные планы: не обмерены и не утверждены', 'isDemo': True,
        'source': 'flutter/tool/campus_map/build_demo_indoor.py', 'approval': None,
        'buildings': [
            building('DEMO-1', 'school-1-7', 'Корпус A', 'Building A',
                     [('A', 'Крыло 1', 'Wing 1', 'yellow'), ('B', 'Крыло 2', 'Wing 2', 'red'), ('C', 'Крыло 3', 'Wing 3', 'blue'), ('D', 'Крыло 4', 'Wing 4', 'green')], floors_a),
            building('DEMO-2', 'sports', 'Спортивный блок', 'Sports wing', [('sport', 'Спортивный блок', 'Sports wing', 'teal')], [sports_json(f) for f in halls]),
            building(BUILDING_B, 'school-8-11', 'Корпус B', 'Building B', BLOCKS, building_b),
        ],
        'graph': {'nodes': graph.nodes, 'edges': graph.edges},
    }
    OUT.write_text(json.dumps(package, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    rooms = [s for b in package['buildings'] for f in b['floors'] for s in f['spaces']]
    print(f'{OUT.name}: помещений {len(rooms)}, с номерами {sum(1 for s in rooms if "number" in s)}, узлов {len(graph.nodes)}, рёбер {len(graph.edges)}, {OUT.stat().st_size // 1024} КБ')


if __name__ == '__main__':
    main()
