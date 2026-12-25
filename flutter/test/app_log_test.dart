import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/services/diagnostics/app_log.dart';
import 'package:primakov_app/widgets/error_boundary.dart';

const _private = 'Иванова Анна, 10-А, каб. 214, +7 900 000-00-00';

void main() {
  late List<String> lines;
  final original = AppLog.sink;
  setUp(() {
    lines = [];
    AppLog.sink = lines.add;
  });
  tearDown(() => AppLog.sink = original);

  test('в пути запроса остаются только имена разделов', () {
    expect(AppLog.maskPath('/api/schedule/user/3f2a9c1e-0000-4000-8000-1234567890ab/2026-12-25'),
        '/api/schedule/user/:id/:id');
    expect(AppLog.maskPath('/api/users/anna@school.ru/QR_Token'), '/api/users/:id/:id');
    expect(AppLog.maskPath('/api/canteen/menu/today'), '/api/canteen/menu/today');
    expect(AppLog.maskPath('/api/people/%D0%98%D0%B2%D0%B0%D0%BD/ivanova'), '/api/people/:id/ivanova');
  });

  test('ошибка сети: тип, статус и маршрут без тела, заголовков и параметров', () {
    final request = RequestOptions(
      path: '/deadlines/42',
      baseUrl: 'https://example.invalid/api',
      method: 'POST',
      queryParameters: {'userId': 'user-42'},
      headers: {'Authorization': 'Bearer secret-token'},
      data: {'password': 'qwerty', 'title': _private},
    );
    AppLog.failure(
      'http',
      DioException(
        requestOptions: request,
        type: DioExceptionType.badResponse,
        message: _private,
        response: Response(requestOptions: request, statusCode: 500, data: {'name': _private}),
      ),
    );
    expect(lines.single, '[http] DioException badResponse 500 POST /api/deadlines/:id');
  });

  test('прочая ошибка: только тип и место в коде', () {
    try {
      throw const FormatException('Unexpected character', '{"lessons": "$_private"}', 3);
    } catch (e, stack) {
      AppLog.failure('schedule.parse', e, stack);
    }
    final text = lines.join('\n');
    expect(text, contains('[schedule.parse] FormatException'));
    expect(text, contains('app_log_test.dart'));
    expect(text, isNot(contains('Иванова')));
    expect(text, isNot(contains('lessons')));
  });

  testWidgets('перехватчик сбоев не выводит текст исключения', (tester) async {
    final printed = <String?>[];
    final previousPrint = debugPrint, previousError = FlutterError.onError;
    final previousPlatform = WidgetsBinding.instance.platformDispatcher.onError;
    final previousBuilder = ErrorWidget.builder;
    debugPrint = (message, {wrapWidth}) => printed.add(message);
    FlutterError.onError = null;
    GlobalErrorHandler.init();
    FlutterError.onError!(FlutterErrorDetails(exception: Exception(_private)));
    WidgetsBinding.instance.platformDispatcher.onError!(Exception(_private), StackTrace.current);
    debugPrint = previousPrint;
    FlutterError.onError = previousError;
    WidgetsBinding.instance.platformDispatcher.onError = previousPlatform;
    ErrorWidget.builder = previousBuilder;

    expect(lines.where((l) => l.startsWith('[flutter]')), hasLength(1));
    expect(lines.where((l) => l.startsWith('[async]')), hasLength(1));
    expect([...lines, ...printed].join('\n'), isNot(contains('Иванова')));
  });

  test('писать в лог можно только через AppLog', () {
    final forbidden = RegExp(
        r'(?<![\w.])(print|debugPrint|debugPrintStack|debugPrintSynchronously|debugPrintThrottled)\s*\(|'
        r'\bdeveloper\.log\s*\(|dart:developer|\bLogInterceptor\b|\b(stdout|stderr)\.|dumpErrorToConsole');
    final found = [
      for (final file in Directory('lib').listSync(recursive: true).whereType<File>())
        if (file.path.endsWith('.dart') && !file.path.replaceAll(r'\', '/').endsWith('diagnostics/app_log.dart'))
          for (final (index, line) in file.readAsLinesSync().indexed)
            if (!line.trimLeft().startsWith('//') && forbidden.hasMatch(line)) '${file.path}:${index + 1}',
    ];
    expect(found, isEmpty, reason: 'Данные людей не должны попасть в системный лог: используйте AppLog');
  });
}
