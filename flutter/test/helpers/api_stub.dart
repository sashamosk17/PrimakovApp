import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/config/app_localizations.dart';

const localizationsDelegates = <LocalizationsDelegate<dynamic>>[
  AppLocalizations.delegate,
  GlobalMaterialLocalizations.delegate,
  GlobalWidgetsLocalizations.delegate,
  GlobalCupertinoLocalizations.delegate,
];

typedef StubReply = ResponseBody Function(RequestOptions options);

/// Подменяет сеть общего Dio: экран, провайдер и сервис работают настоящие.
class ApiStub implements HttpClientAdapter {
  ApiStub(this.reply);

  StubReply reply;
  final List<RequestOptions> requests = [];

  static ApiStub install(StubReply reply) {
    final dio = ApiConfig.createDio();
    final previous = dio.httpClientAdapter;
    final stub = ApiStub(reply);
    dio.httpClientAdapter = stub;
    // Большие ответы Dio разбирает в отдельном изоляте, а он в тестовом времени не завершается
    final transformer = dio.transformer;
    dio.transformer = SyncTransformer();
    addTearDown(() => dio
      ..httpClientAdapter = previous
      ..transformer = transformer);
    return stub;
  }

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    requests.add(options);
    return reply(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody jsonReply(int status, Object body, {Map<String, List<String>> headers = const {}}) =>
    ResponseBody.fromString(jsonEncode(body), status, headers: {
      Headers.contentTypeHeader: ['application/json'],
      ...headers,
    });

ResponseBody errorReply(int status, String message, {Map<String, List<String>> headers = const {}}) =>
    jsonReply(status, {
      'status': 'error',
      'error': {'message': message}
    }, headers: headers);

Never offline(RequestOptions options) =>
    throw DioException.connectionError(requestOptions: options, reason: 'SocketException: 10.0.0.1');

Future<void> pumpScreen(
  WidgetTester tester,
  Widget screen, {
  String lang = 'ru',
  Size size = const Size(420, 1000),
  List<Override> overrides = const [],
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: overrides,
    child: MaterialApp(
      locale: Locale(lang),
      localizationsDelegates: localizationsDelegates,
      supportedLocales: const [Locale('ru'), Locale('en')],
      home: screen,
    ),
  ));
  await tester.pump();
}
