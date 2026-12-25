// ignore_for_file: invalid_use_of_visible_for_testing_member, avoid_print
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/config/api_config.dart';
import 'package:primakov_app/config/app_theme.dart';
import 'package:primakov_app/providers/session_client_provider.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';

import '../../test/campus_map/demo_package.dart';
import '../../test/helpers/api_stub.dart';
import 'app_run.dart';
import 'bench_kit.dart';
import 'map_run.dart';

/// Замеры на устройстве. Запускает и собирает результат scripts/perf/device.mjs, описание — docs/engineering/performance.md.
const _dir = '/data/local/tmp/primakov_bench';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setPreferredOrientations(const [DeviceOrientation.landscapeLeft]);
  await Hive.initFlutter();
  await OfflineCacheService().init();
  await initializeDateFormatting('ru');
  final config = jsonDecode(File('$_dir/config.json').readAsStringSync()) as Map<String, dynamic>;
  final demo = DemoPackage('$_dir/indoor.json');
  final network = ApiStub((o) => switch (appReply(o.path)) {
        final data? => jsonReply(200, {'status': 'success', 'data': data}),
        null => mapReply(demo, o),
      });
  final Dio dio = ApiConfig.createDio()..httpClientAdapter = network;
  final blank = ProviderScope(
    key: UniqueKey(),
    overrides: [sessionClientProvider.overrideWithValue(dio)],
    child: MaterialApp(
      navigatorKey: navigator,
      theme: AppTheme.lightTheme,
      locale: const Locale('ru'),
      supportedLocales: const [Locale('ru'), Locale('en')],
      localizationsDelegates: localizationsDelegates,
      home: const Scaffold(body: Center(child: Text('Замер'))),
    ),
  );
  startFrameLog();
  runApp(blank);
  await pause(2500);
  try {
    if (config['scenario'] == 'app') {
      await runApplication(dio: dio, network: network, blank: blank);
    } else {
      await step('blank', () async {});
      await runMap(config['mode'] as String, isWarm: config['warm'] == true);
    }
  } catch (e, s) {
    say({'event': 'error', 'message': '$e'.split('\n').first});
    print(s);
  }
  say({'event': 'done'});
}
