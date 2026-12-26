import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/domain/indoor.dart';
import 'package:primakov_app/features/campus_map/domain/indoor_search.dart';

import 'demo_package.dart';

void main() {
  final demo = DemoPackage.twoBuildings();
  final map = DemoPackage.campus();
  List<IndoorSpace> find(String query) => [for (final h in searchSpaces(demo.catalog, map, query)) h.space];

  test('одинаковые номера в разных корпусах находятся оба', () {
    expect(find('101').take(2).map((s) => (s.building, s.number)), [('DEMO-1', '101'), ('DEMO-2', '101')]);
  });

  test('корпус, блок и этаж уточняют запрос', () {
    expect(find('демо-корпус 2 101').first.building, 'DEMO-2');
    expect(find('блок б туалет').every((s) => s.block == 'B' && s.type == SpaceType.wc), isTrue);
    expect(find('лаборатория 3 этаж'), isNotEmpty);
    expect(find('лаборатория 3 этаж').every((s) => s.level == 3 && s.type == SpaceType.lab), isTrue);
    expect(find('floor 2 library').single.type, SpaceType.library);
    expect(find('2-й этаж').every((s) => s.level == 2), isTrue);
  });

  test('начало номера, название RU/EN, тип и синонимы', () {
    expect(find('20').every((s) => s.number!.startsWith('20')), isTrue);
    expect(find('робототехника').first.number, '205');
    expect(find('Robotics').first.number, '205');
    expect(find('роботы').first.number, '205');
    expect(find('книги').first.type, SpaceType.library);
    expect(find('каб 205').first.number, '205');
    expect(find('кабинет 205').first.number, '205');
  });

  test('ничего лишнего', () {
    expect(find(''), isEmpty);
    expect(find('?'), isEmpty);
    expect(find('космодром'), isEmpty);
    expect(find('999'), isEmpty);
    expect(find('тренерская'), isEmpty, reason: 'служебное');
  });
}
