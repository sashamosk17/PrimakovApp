import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';

/// Отказ сервера с кодом ответа. Текст — для логов и сравнения, на экран он не выводится.
class ApiFailure implements Exception {
  const ApiFailure(this.message, {this.statusCode, this.retryAfter, this.offline = false});

  factory ApiFailure.fromDio(DioException e, String message) {
    final seconds = int.tryParse(e.response?.headers.value('retry-after') ?? '');
    // В браузере Retry-After может быть скрыт CORS: срок есть и в тексте лимитов сервера
    final minutes = int.tryParse(RegExp(r'(\d+) minute').firstMatch(message)?.group(1) ?? '');
    return ApiFailure(
      message,
      statusCode: e.response?.statusCode,
      retryAfter: seconds != null
          ? Duration(seconds: seconds)
          : minutes != null
              ? Duration(minutes: minutes)
              : null,
      offline: e.response == null,
    );
  }

  final String message;
  final int? statusCode;
  final Duration? retryAfter;
  final bool offline;

  bool get rateLimited => statusCode == 429;

  /// Сколько минут ждать, с округлением вверх; null — сервер срок не назвал.
  int? get waitMinutes => retryAfter == null ? null : (retryAfter!.inSeconds / 60).ceil().clamp(1, 1440);

  @override
  String toString() => 'Exception: $message';
}

const rateLimit = 'Слишком много запросов, подождите минуту';
const unavailable = 'Не удалось получить данные. Повторите попытку.';

String uiError(Object error) =>
    error is DioException && error.response?.statusCode == 429
        ? rateLimit
        : unavailable;

String errorText(BuildContext context, String? message) {
  final english = Localizations.localeOf(context).languageCode == 'en';
  if (message == rateLimit) {
    return english ? 'Too many requests. Wait a minute.' : rateLimit;
  }
  return english ? 'Could not load data. Try again.' : unavailable;
}
