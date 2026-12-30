/// BE-295, BE-296, BE-305: анкеты ученика и результаты учителя.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/screens/survey/survey_results_screen.dart';
import 'package:primakov_app/screens/survey/surveys_screen.dart';

import 'helpers/api_stub.dart';

const _questions = [
  {'id': 'q1', 'kind': 'RATING', 'text': 'Понятно объясняет', 'textEn': 'Explains clearly'},
  {'id': 'q2', 'kind': 'RATING', 'text': 'Можно задать вопрос', 'textEn': null},
  {'id': 'q3', 'kind': 'TEXT', 'text': 'Что было полезно?', 'textEn': null},
];

Map<String, Object?> _survey({bool done = false}) => {
      'id': 's1', 'title': 'Декабрь', 'titleEn': 'December', 'endsOn': '2026-12-30', 'questions': _questions,
      'teachers': [
        {'id': 't1', 'name': 'Соколова Анна', 'subjects': ['Алгебра', 'Геометрия'], 'isCompleted': true},
        {'id': 't2', 'name': 'Смирнов Олег', 'subjects': ['Физика'], 'isCompleted': done},
      ],
    };

/// Опрос об одном преподавателе и предмете.
Map<String, Object?> _targeted({String title = 'Оценка преподавания'}) => {
      'id': 's2', 'title': title, 'titleEn': 'Teaching survey', 'endsOn': '2027-01-13', 'subject': 'Алгебра', 'questions': _questions,
      'teachers': [{'id': 't1', 'name': 'Соколова Анна', 'subjects': ['Алгебра'], 'isCompleted': false}],
    };

Map<String, Object?> _results(Map<String, Object?> teacher) => {
      'id': 's1', 'title': 'Осень', 'titleEn': null, 'startsOn': '2026-10-12', 'endsOn': '2026-10-25', 'questions': _questions,
      'teachers': [{'teacherId': 't1', 'teacherName': 'Соколова Анна', ...teacher}],
    };

Future<void> _pump(WidgetTester tester, Widget screen, {String lang = 'ru', Size size = const Size(420, 1000)}) =>
    pumpScreen(tester, screen, lang: lang, size: size, overrides: [
      sessionClientProvider.overrideWithValue(ApiConfig.createDio()),
    ]);

void main() {
  setUpAll(() async {
    await initializeDateFormatting('ru');
    await initializeDateFormatting('en');
  });

  Future<ApiStub> openForm(WidgetTester tester, {int status = 201, Size size = const Size(420, 1000)}) async {
    var sent = false;
    final api = ApiStub.install((options) {
      if (options.method != 'POST') return jsonReply(200, {'status': 'success', 'data': [_survey(done: sent)]});
      sent = status != 500;
      return status == 201 ? jsonReply(201, {'status': 'success', 'data': {}}) : errorReply(status, 'x');
    });
    await _pump(tester, const SurveysScreen(), size: size);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Смирнов Олег'));
    await tester.pump();
    await tester.tap(find.text('Смирнов Олег'));
    await tester.pumpAndSettle();
    return api;
  }

  Future<void> tapSend(WidgetTester tester) async {
    await tester.scrollUntilVisible(find.text('Отправить'), 200, scrollable: find.byType(Scrollable).last);
    await tester.tap(find.text('Отправить'));
    await tester.pumpAndSettle();
  }

  testWidgets('анкета отправляется с «затрудняюсь ответить» и без пустого комментария, затем отмечена', (tester) async {
    final api = await openForm(tester);
    await tester.tap(find.text('4').first);
    await tester.tap(find.text('Затрудняюсь ответить').last);
    await tapSend(tester);

    final post = api.requests.singleWhere((r) => r.method == 'POST');
    expect(post.path, '/surveys/s1/forms');
    expect(post.data, {
      'teacherId': 't2',
      'answers': [{'questionId': 'q1', 'rating': 4}, {'questionId': 'q2', 'rating': null}],
    });
    expect(find.text('Анкета отправлена'), findsNWidgets(2));
    expect(find.text('Заполнить'), findsNothing);
  });

  testWidgets('в списке и в шапке анкеты видно, кого и по какому предмету оценивают', (tester) async {
    ApiStub.install((_) => jsonReply(200, {'status': 'success', 'data': [_targeted(), _targeted(title: 'Зимний семестр')]}));
    await _pump(tester, const SurveysScreen());
    await tester.pumpAndSettle();
    expect(find.text('Соколова Анна'), findsNWidgets(2));
    expect(find.text('Алгебра'), findsNWidgets(2));
    expect(find.text('До 13 января включительно'), findsOneWidget);
    expect(find.text('Зимний семестр · До 13 января включительно'), findsOneWidget);
    expect(find.textContaining('Ответы анонимные'), findsOneWidget);

    await tester.tap(find.text('Соколова Анна').first);
    await tester.pumpAndSettle();
    expect(find.text('Вы оцениваете'), findsOneWidget);
    expect(find.text('Соколова Анна'), findsOneWidget);
    expect(find.text('Алгебра'), findsOneWidget);
  });

  testWidgets('опрос обо всех преподавателях: заголовок опроса и предметы на месте', (tester) async {
    ApiStub.install((_) => jsonReply(200, {'status': 'success', 'data': [_survey()]}));
    await _pump(tester, const SurveysScreen());
    await tester.pumpAndSettle();
    expect(find.text('Декабрь'), findsOneWidget);
    expect(find.text('До 30 декабря включительно'), findsOneWidget);
    expect(find.text('Алгебра, Геометрия'), findsOneWidget);
  });

  testWidgets('без ответа на вопрос с оценкой запрос не уходит', (tester) async {
    final api = await openForm(tester);
    await tester.tap(find.text('4').first);
    await tapSend(tester);
    expect(find.text('Ответьте на все вопросы с оценкой'), findsOneWidget);
    expect(api.requests.where((r) => r.method == 'POST'), isEmpty);
  });

  testWidgets('сбой оставляет ответы на экране, 409 возвращает к списку', (tester) async {
    for (final (status, onForm) in [(500, true), (409, false)]) {
      await openForm(tester, status: status);
      await tester.tap(find.text('5').first);
      await tester.tap(find.text('5').last);
      await tapSend(tester);
      expect(find.text('Отправить'), onForm ? findsOneWidget : findsNothing, reason: '$status');
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
    }
  });

  testWidgets('узкий экран и крупный шрифт: анкета без переполнений', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await openForm(tester, size: const Size(320, 700));
    await tester.scrollUntilVisible(find.text('Отправить'), 200, scrollable: find.byType(Scrollable).last);
    expect(tester.takeException(), isNull);
  });

  testWidgets('нет опросов и ошибка сети — разные сообщения, повтор загружает снова', (tester) async {
    final api = ApiStub.install(offline);
    await _pump(tester, const SurveysScreen());
    await tester.pumpAndSettle();
    expect(find.text('Сейчас опросов нет'), findsNothing);
    api.reply = (_) => jsonReply(200, {'status': 'success', 'data': []});
    await tester.tap(find.text('Повторить'));
    await tester.pumpAndSettle();
    expect(find.text('Сейчас опросов нет'), findsOneWidget);
  });

  testWidgets('английский: название и вопросы из перевода', (tester) async {
    ApiStub.install((_) => jsonReply(200, {'status': 'success', 'data': [_survey()]}));
    await _pump(tester, const SurveysScreen(), lang: 'en');
    await tester.pumpAndSettle();
    expect(find.text('December'), findsOneWidget);
    await tester.tap(find.text('Смирнов Олег'));
    await tester.pumpAndSettle();
    expect(find.text('Explains clearly'), findsOneWidget);
    expect(find.text('Можно задать вопрос'), findsOneWidget);
  });

  testWidgets('учитель видит среднюю, «мало ответов», комментарии и скрытие малых выборок', (tester) async {
    ApiStub.install((_) => jsonReply(200, {
          'status': 'success',
          'data': [
            _results({
              'forms': 24, 'isWithheld': false,
              'questions': [
                {..._questions[0], 'rated': 22, 'unsure': 2, 'average': 4.625},
                {..._questions[1], 'rated': 4, 'unsure': 20, 'average': null},
              ],
              'comments': [{'id': 'c1', 'questionId': 'q3', 'text': 'Разбор ошибок', 'isHidden': false}],
            }),
            _results({'forms': 3, 'isWithheld': true, 'questions': [], 'comments': []}),
          ],
        }));
    await _pump(tester, const SurveyResultsScreen(), size: const Size(420, 1600));
    await tester.pumpAndSettle();
    expect(find.text('4,63'), findsOneWidget);
    expect(find.text('оценок: 22, затруднились: 2'), findsOneWidget);
    expect(find.text('мало ответов'), findsOneWidget);
    expect(find.text('Разбор ошибок'), findsOneWidget);
    expect(find.textContaining('Анкет меньше пяти'), findsOneWidget);
  });

  test('анкеты открывает ученик, результаты — учитель', () {
    expect(UserRole.values.where((r) => r.canTakeSurveys), [UserRole.STUDENT]);
    expect(UserRole.values.where((r) => r.hasSurveyResults), [UserRole.TEACHER]);
  });
}
