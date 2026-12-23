/// API Configuration
/// Converted from axiosInstance.ts

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

class ApiConfig {
  static final baseUrl =
      validateUrl(const String.fromEnvironment('API_BASE_URL'));
  static String validateUrl(String value, {bool release = kReleaseMode}) {
    final uri = Uri.tryParse(value);
    if (uri != null &&
        uri.host.isNotEmpty &&
        uri.userInfo.isEmpty &&
        !uri.hasQuery &&
        !uri.hasFragment &&
        (uri.scheme == 'https' ||
            (!release &&
                uri.scheme == 'http' &&
                const {'localhost', '127.0.0.1', '10.0.2.2', '::1'}
                    .contains(uri.host)))) return value;
    throw StateError(
        'Set API_BASE_URL to an HTTPS endpoint or a debug loopback URL');
  }

  static bool _expired = false;
  static bool _changeRequired = false;

  /// Callback executed when backend returns 401 Unauthorized (e.g. token expired)
  static void Function()? onUnauthorized;

  /// Callback для 403 PASSWORD_CHANGE_REQUIRED (ACC-01): показать экран обязательной смены пароля.
  static void Function()? onPasswordChangeRequired;

  // Singleton Dio instance
  static final Dio _dio = _createDio();

  static Dio sessionClient(String? token) {
    final dio = _createDio(timeout: const Duration(seconds: 10));
    if (token != null) dio.options.headers['Authorization'] = 'Bearer $token';
    return dio;
  }

  static Dio _createDio({Duration timeout = const Duration(seconds: 30)}) {
    final dio = Dio(
      BaseOptions(
        baseUrl: baseUrl,
        connectTimeout: timeout,
        receiveTimeout: timeout,
        contentType: 'application/json',
      ),
    );

    // Request interceptor: Add JWT token to headers
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          // Заголовки (Authorization с JWT) и тела в лог не пишем; в релизе логов нет совсем
          if (kDebugMode)
            debugPrint('Request: ${options.method} ${options.uri.path}');
          return handler.next(options);
        },
        onResponse: (response, handler) {
          if (kDebugMode)
            debugPrint(
                'Response: ${response.statusCode} ${response.requestOptions.uri.path}');
          return handler.next(response);
        },
        onError: (DioException error, handler) {
          if (kDebugMode) {
            debugPrint(
                'DioError: ${error.type} ${error.response?.statusCode} ${error.requestOptions.uri.path}');
          }

          final sent = error.requestOptions.headers['Authorization'];
          if (sent == null ||
              sent != _dio.options.headers['Authorization'] ||
              _expired) return handler.next(error);
          if (error.response?.statusCode == 401) {
            _expired = true;
            onUnauthorized?.call();
          }
          // Учётка с временным паролем: до смены пароля сервер открывает только профиль и смену пароля
          final body = error.response?.data;
          if (!_changeRequired &&
              error.response?.statusCode == 403 &&
              body is Map &&
              body['error'] is Map &&
              body['error']['code'] == 'PASSWORD_CHANGE_REQUIRED') {
            _changeRequired = true;
            onPasswordChangeRequired?.call();
          }
          return handler.next(error);
        },
      ),
    );

    return dio;
  }

  static Dio createDio() {
    return _dio;
  }

  static void setToken(String token) {
    _expired = false;
    _changeRequired = false;
    _dio.options.headers['Authorization'] = 'Bearer $token';
  }

  static void clearToken() {
    _dio.options.headers.remove('Authorization');
  }
}
