import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

/// Единственное место, откуда приложение пишет в системный лог (FL-39).
///
/// Лог телефона читают другие люди и программы, поэтому сюда не попадают тексты ошибок, тела ответов,
/// заголовки, параметры и id: только тип сбоя, статус, маршрут без значений и место в коде.
/// Прямые `print`/`debugPrint` в `lib/` запрещает `test/app_log_test.dart`.
abstract final class AppLog {
  static void Function(String line) sink = _write;

  static void _write(String line) => debugPrint(line);

  /// Разделы API пишутся строчными латинскими буквами; остальное (id, дата, почта, имя, код) — это значение.
  static final _section = RegExp(r'^[a-z][a-z-]*$');

  static String maskPath(String path) =>
      path.split('/').map((part) => part.isEmpty || _section.hasMatch(part) ? part : ':id').join('/');

  /// Успешный запрос. Только в отладке: в релизе это был бы журнал действий человека.
  static void request(RequestOptions options, {int? status}) {
    if (kDebugMode) sink('[http] ${options.method} ${maskPath(options.uri.path)}${status == null ? '' : ' $status'}');
  }

  /// Сбой: пишется и в релизе, иначе жалобу пользователя не разобрать.
  static void failure(String area, Object error, [StackTrace? stack]) {
    if (error is DioException) {
      final request = error.requestOptions;
      sink('[$area] DioException ${error.type.name} ${error.response?.statusCode ?? '-'} '
          '${request.method} ${maskPath(request.uri.path)}');
      return;
    }
    sink('[$area] ${error.runtimeType}');
    // В кадрах стека только имена функций и строки кода
    if (stack != null) stack.toString().trim().split('\n').take(kDebugMode ? 12 : 4).forEach(sink);
  }
}
