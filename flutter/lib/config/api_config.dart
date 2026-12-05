/// API Configuration
/// Converted from axiosInstance.ts

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

class ApiConfig {
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://primakov.ddns.net:3000/api',
  );

  /// Callback executed when backend returns 401 Unauthorized (e.g. token expired)
  static void Function()? onUnauthorized;

  /// Callback для 403 PASSWORD_CHANGE_REQUIRED (ACC-01): показать экран обязательной смены пароля.
  static void Function()? onPasswordChangeRequired;

  // Singleton Dio instance
  static final Dio _dio = _createDio();

  static Dio _createDio() {
    final dio = Dio(
      BaseOptions(
        baseUrl: baseUrl,
        connectTimeout: const Duration(seconds: 30),
        receiveTimeout: const Duration(seconds: 30),
        contentType: 'application/json',
      ),
    );

    // Request interceptor: Add JWT token to headers
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          // Заголовки (Authorization с JWT) и тела в лог не пишем; в релизе логов нет совсем
          if (kDebugMode) debugPrint('Request: ${options.method} ${options.uri.path}');
          return handler.next(options);
        },
        onResponse: (response, handler) {
          if (kDebugMode) debugPrint('Response: ${response.statusCode} ${response.requestOptions.uri.path}');
          return handler.next(response);
        },
        onError: (DioException error, handler) {
          if (kDebugMode) {
            debugPrint('DioError: ${error.type} ${error.response?.statusCode} ${error.requestOptions.uri.path}');
          }

          // Handle 401 and logout automatically
          if (error.response?.statusCode == 401) {
            onUnauthorized?.call();
          }
          // Учётка с временным паролем: до смены пароля сервер открывает только профиль и смену пароля
          final body = error.response?.data;
          if (error.response?.statusCode == 403 &&
              body is Map &&
              body['error'] is Map &&
              body['error']['code'] == 'PASSWORD_CHANGE_REQUIRED') {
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
    _dio.options.headers['Authorization'] = 'Bearer $token';
  }

  static void clearToken() {
    _dio.options.headers.remove('Authorization');
  }

  static void setBaseUrl(String url) {
    _dio.options.baseUrl = url;
  }
}
