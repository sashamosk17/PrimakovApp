import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/domain/campus_map.dart';
import 'package:primakov_app/features/campus_map/domain/geometry.dart';

CampusMap loadCampus() => CampusMap.fromJson(
    jsonDecode(File('assets/campus/campus_map.json').readAsStringSync()) as Map<String, dynamic>);

void main() {
  late CampusMap map;
  setUpAll(() => map = loadCampus());

  test('id уникальны, родители существуют, названия есть на двух языках', () {
    final ids = map.objects.map((o) => o.id).toList();
    expect(ids.toSet().length, ids.length);
    for (final o in map.objects) {
      expect(o.name.of('ru'), isNotEmpty, reason: o.id);
      expect(o.name.of('en'), isNot(matches('[А-Яа-я]')), reason: o.id);
      expect(o.short.of('en'), isNot(matches('[А-Яа-я]')), reason: o.id);
      if (o.parentId != null) expect(ids, contains(o.parentId));
    }
  });

  test('у каждого объекта есть геометрия — своя или у вложенных блоков', () {
    for (final o in map.objects) {
      expect(map.partsOf(o.id), isNotEmpty, reason: o.id);
    }
    expect(map.childrenOf('school-8-11').map((o) => o.id), containsAll(['atrium', 'science', 'arts', 'canteen']));
  });

  test('контуры лежат в границах территории, высоты положительны', () {
    for (final o in map.objects) {
      for (final p in o.parts) {
        expect(p.height, greaterThan(0));
        for (final v in p.points) {
          expect(map.campus.inflate(20).contains(v), isTrue, reason: '${o.id} $v');
        }
      }
    }
  });

  test('части зданий не накладываются: центр одной не лежит внутри другой', () {
    final parts = [for (final o in map.objects) for (final p in o.parts) (o.id, p)];
    for (final (idA, a) in parts) {
      for (final (idB, b) in parts) {
        if (!identical(a, b)) expect(containsPoint(b.points, centroid(a.points)), isFalse, reason: '$idA в $idB');
      }
    }
  });

  test('поиск находит по-русски и по-английски, по наполнению и без учёта регистра и «ё»', () {
    List<String> ids(String q) => map.search(q).map((o) => o.id).toList();
    expect(ids('СТАДИОН'), ['stadium']);
    expect(ids('stadium'), contains('stadium'));
    expect(ids('взлет'), containsAll(['vzlet-1', 'vzlet-2']));
    expect(ids('бассейн'), contains('sports'));
    expect(ids('  '), hasLength(map.objects.length));
    expect(ids('космодром'), isEmpty);
  });

  test('геометрия: точка в многоугольнике, выпуклая оболочка', () {
    const square = [Offset(0, 0), Offset(10, 0), Offset(10, 10), Offset(0, 10)];
    expect(containsPoint(square, const Offset(5, 5)), isTrue);
    expect(containsPoint(square, const Offset(15, 5)), isFalse);
    expect(convexHull([...square, const Offset(5, 5)]), hasLength(4));
  });
}
