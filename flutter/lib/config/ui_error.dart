import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';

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
