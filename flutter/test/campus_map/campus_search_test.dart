import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/domain/campus_map.dart';
import 'package:primakov_app/features/campus_map/domain/campus_search.dart';

import 'campus_map_data_test.dart' show loadCampus;

void main() {
  late CampusMap map;
  setUpAll(() => map = loadCampus());
  List<String> ids(String q) => [for (final hit in searchCampus(map, q)) hit.object.id];

  test('без учёта регистра, «ё», кавычек и тире, на двух языках', () {
    expect(ids('СТАДИОН'), ['stadium']);
    expect(ids('stadium').first, 'stadium');
    expect(ids('взлет'), containsAll(['vzlet-1', 'vzlet-2']));
    expect(ids('блок наука').first, 'science');
    expect(ids('1-7').first, 'school-1-7');
    expect(ids('  '), hasLength(map.objects.length));
    expect(ids('космодром'), isEmpty);
  });

  test('синонимы и сокращения', () {
    for (final (query, id) in [
      ('садик', 'preschool'),
      ('детский сад', 'preschool'),
      ('kindergarten', 'preschool'),
      ('старшая школа', 'school-8-11'),
      ('начальная школа', 'school-1-7'),
      ('столовка', 'canteen'),
      ('обед', 'canteen'),
      ('фок', 'sports'),
      ('спортзал', 'sports'),
      ('футбол', 'stadium'),
      ('общежитие', 'boarding-3'),
      ('dorm', 'boarding-3'),
      ('допы', 'extra'),
      ('гардероб', 'lobby'),
      ('учителя', 'teachers'),
    ]) {
      expect(ids(query), isNotEmpty, reason: query);
      expect(ids(query).first, id, reason: query);
    }
  });

  test('номер класса ведёт в свой корпус и не путает 1 и 11', () {
    expect(ids('5 класс').first, 'school-1-7');
    expect(ids('9 класс').first, 'school-8-11');
    expect(ids('11 класс'), ['school-8-11']);
    expect(ids('1 класс'), isNot(contains('school-8-11')));
  });

  test('название важнее наполнения, корпус важнее блока при равенстве', () {
    expect(ids('спорт').first, 'sports');
    expect(ids('пансион').take(2), ['boarding-3', 'boarding-4']);
    expect(ids('пансион 4').first, 'boarding-4');
    expect(ids('уч').first, 'school-1-7');
  });

  test('опечатка в одну букву прощается, но точное совпадение выше', () {
    expect(ids('стодион').first, 'stadium');
    expect(ids('столовоя').first, 'canteen');
  });

  test('результат объясняет, почему он найден', () {
    expect(searchCampus(map, 'бассейн').firstWhere((h) => h.object.id == 'sports').reason?.of('ru'), 'Бассейн');
    expect(searchCampus(map, 'зал').first.reason?.of('ru'), 'Зал');
    expect(searchCampus(map, 'стадион').first.reason, isNull);
  });

  test('запрос без букв и цифр ничего не находит', () {
    for (final q in ['?', '!!!', '«»', '-', '学校']) {
      expect(ids(q), isEmpty, reason: q);
    }
  });

  test('бассейн — сначала спортивное ядро', () {
    expect(ids('бассейн').first, 'sports');
    expect(ids('pool').first, 'sports');
  });

  test('класс с буквой и порядковое числительное', () {
    for (final (query, id) in [('5а', 'school-1-7'), ('5 «А»', 'school-1-7'), ('10б', 'school-8-11'), ('9-й класс', 'school-8-11'), ('11th grade', 'school-8-11')]) {
      expect(ids(query), isNotEmpty, reason: query);
      expect(ids(query).first, id, reason: query);
    }
  });
}
