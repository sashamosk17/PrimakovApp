/// User Service
/// API service for user-related operations

import 'dart:typed_data';

import 'package:dio/dio.dart';
import '../../config/api_config.dart';
import '../../config/ui_error.dart';
import '../../models/api_models.dart';

class Teacher {
  final String id;
  final String firstName;
  final String lastName;
  final String fullName;

  Teacher({
    required this.id,
    required this.firstName,
    required this.lastName,
    required this.fullName,
  });

  factory Teacher.fromJson(Map<String, dynamic> json) {
    return Teacher(
      id: json['id'] as String,
      firstName: json['firstName'] as String,
      lastName: json['lastName'] as String,
      fullName: json['fullName'] as String,
    );
  }
}

class UserService {
  late final Dio _dio;

  UserService() {
    _dio = ApiConfig.createDio();
  }

  Future<List<Teacher>> getTeachers() async {
    try {
      final response = await _dio.get('/users/teachers');

      if (response.data['status'] == 'success') {
        final data = response.data['data'] as List;
        return data.map((e) => Teacher.fromJson(e as Map<String, dynamic>)).toList();
      }

      return _defaultTeachers;
    } catch (_) {
      return _defaultTeachers;
    }
  }

  // НОВЫЙ: GET /api/users/me
  Future<User> getCurrentUser() async {
    try {
      final response = await _dio.get('/users/me');
      final responseData = response.data as Map<String, dynamic>;

      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to load profile');
      }

      final data = responseData['data'] as Map<String, dynamic>;
      return User.fromJson(data);
    } on DioException catch (e) {
      throw Exception('Failed to load profile: ${e.message}');
    }
  }

  // PUT /api/users/me
  Future<User> updateProfile({
    String? firstName,
    String? lastName,
    String? avatarUrl,
    bool? twoFactorEnabled,
    String? birthDate,
    String? phone,
    String? telegram,
  }) async {
    try {
      final response = await _dio.put(
        '/users/me',
        data: {
          if (firstName != null) 'firstName': firstName,
          if (lastName != null) 'lastName': lastName,
          if (avatarUrl != null) 'avatarUrl': avatarUrl,
          if (twoFactorEnabled != null) 'twoFactorEnabled': twoFactorEnabled,
          if (birthDate != null) 'birthDate': birthDate,
          if (phone != null) 'phone': phone,
          if (telegram != null) 'telegram': telegram,
        },
      );

      final responseData = response.data as Map<String, dynamic>;

      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to update profile');
      }

      final data = responseData['data'] as Map<String, dynamic>;
      return User.fromJson(data);
    } on DioException catch (e) {
      throw Exception('Failed to update profile: ${e.message}');
    }
  }

  // GET /api/users/me/sessions
  Future<List<UserSession>> getSessions() async {
    try {
      final response = await _dio.get('/users/me/sessions');
      final responseData = response.data as Map<String, dynamic>;

      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to load sessions');
      }

      final data = responseData['data'] as List;
      return data.map((e) => UserSession.fromJson(e as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      throw Exception('Failed to load sessions: ${e.message}');
    }
  }

  // DELETE /api/users/me/sessions/:sessionId
  Future<void> revokeSession(String sessionId) async {
    try {
      final response = await _dio.delete('/users/me/sessions/$sessionId');
      final responseData = response.data as Map<String, dynamic>;

      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to revoke session');
      }
    } on DioException catch (e) {
      throw Exception('Failed to revoke session: ${e.message}');
    }
  }

  // GET /api/users/me/stats
  Future<UserStats> getStats() async {
    try {
      final response = await _dio.get('/users/me/stats');
      final responseData = response.data as Map<String, dynamic>;

      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to load stats');
      }

      final data = responseData['data'] as Map<String, dynamic>;
      return UserStats.fromJson(data);
    } on DioException catch (e) {
      throw Exception('Failed to load stats: ${e.message}');
    }
  }

  // GET /api/users/me/notifications
  Future<NotificationSettings> getNotificationSettings() async {
    try {
      final response = await _dio.get('/users/me/notifications');
      final responseData = response.data as Map<String, dynamic>;

      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to load notification settings');
      }

      final data = responseData['data'] as Map<String, dynamic>;
      return NotificationSettings.fromJson(data);
    } on DioException catch (e) {
      throw Exception('Failed to load notification settings: ${e.message}');
    }
  }

  // PUT /api/users/me/notifications
  Future<NotificationSettings> updateNotificationSettings(NotificationSettings settings) async {
    try {
      final response = await _dio.put(
        '/users/me/notifications',
        data: settings.toJson(),
      );
      final responseData = response.data as Map<String, dynamic>;

      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to update notification settings');
      }

      final data = responseData['data'] as Map<String, dynamic>;
      return NotificationSettings.fromJson(data);
    } on DioException catch (e) {
      throw Exception('Failed to update notification settings: ${e.message}');
    }
  }

  // НОВЫЙ: PUT /api/users/me/password
  /// Меняет пароль и возвращает новый токен: сервер отзывает токены, выданные до смены пароля.
  Future<String> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    try {
      final response = await _dio.put(
        '/users/me/password',
        data: {
          'currentPassword': currentPassword,
          'newPassword': newPassword,
        },
      );

      final responseData = response.data as Map<String, dynamic>;
      final token = (responseData['data'] as Map<String, dynamic>?)?['token'] as String?;
      if (responseData['status'] == 'error' || token == null) {
        throw Exception(_errorMessage(responseData, 'Failed to change password'));
      }
      return token;
    } on DioException catch (e) {
      throw ApiFailure.fromDio(e, _dioErrorMessage(e, 'Failed to change password'));
    }
  }

  // GET /api/users/directory
  Future<List<User>> searchDirectory({
    String? query,
    String? role,
    String? groupName,
  }) async {
    try {
      final response = await _dio.get(
        '/users/directory',
        queryParameters: {
          if (query != null && query.isNotEmpty) 'query': query,
          if (role != null && role.isNotEmpty) 'role': role,
          if (groupName != null && groupName.isNotEmpty) 'groupName': groupName,
          'limit': 100,
        },
      );

      final responseData = response.data as Map<String, dynamic>;
      if (responseData['status'] == 'success') {
        final data = responseData['data'] as Map<String, dynamic>;
        final usersList = data['users'] as List? ?? [];
        return usersList.map((e) => User.fromJson(e as Map<String, dynamic>)).toList();
      }
      throw Exception(_errorMessage(responseData, 'Failed to load directory'));
    } on DioException catch (e) {
      throw Exception(_dioErrorMessage(e, 'Failed to load directory'));
    }
  }

  // GET /api/users/:id/avatar — только для пользователей с hasAvatar
  Future<Uint8List> getAvatar(String userId) async {
    final response = await _dio.get<List<int>>(
      '/users/$userId/avatar',
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(response.data ?? const []);
  }

  // GET /api/users/:id/profile
  Future<UserProfileData> getUserProfile(String userId, {String? date}) async {
    try {
      final response = await _dio.get(
        '/users/$userId/profile',
        queryParameters: {
          if (date != null) 'date': date,
        },
      );

      final responseData = response.data as Map<String, dynamic>;
      if (responseData['status'] == 'success') {
        final data = responseData['data'] as Map<String, dynamic>;
        return UserProfileData.fromJson(data);
      }
      throw Exception(_errorMessage(responseData, 'Failed to load profile'));
    } on DioException catch (e) {
      throw Exception(_dioErrorMessage(e, 'Failed to load profile'));
    }
  }

  static String _errorMessage(Map<String, dynamic> body, String fallback) {
    final error = body['error'];
    // Ошибка валидации: конкретная причина лежит в details
    final details = error is Map ? error['details'] : null;
    if (details is List && details.isNotEmpty && details.first is Map && details.first['message'] is String) {
      return details.first['message'] as String;
    }
    if (error is Map && error['message'] is String) return error['message'] as String;
    return fallback;
  }

  static String _dioErrorMessage(DioException e, String fallback) {
    final body = e.response?.data;
    if (body is Map<String, dynamic>) return _errorMessage(body, fallback);
    return e.message ?? fallback;
  }

  static final List<Teacher> _defaultTeachers = [
    Teacher(id: 'teacher-1', firstName: 'Анна', lastName: 'Смирнова', fullName: 'Смирнова Анна'),
    Teacher(id: 'teacher-2', firstName: 'Дмитрий', lastName: 'Волков', fullName: 'Волков Дмитрий'),
    Teacher(id: 'teacher-3', firstName: 'Елена', lastName: 'Соколова', fullName: 'Соколова Елена'),
    Teacher(id: 'teacher-4', firstName: 'Михаил', lastName: 'Васильев', fullName: 'Васильев Михаил'),
    Teacher(id: 'teacher-5', firstName: 'Ольга', lastName: 'Морозова', fullName: 'Морозова Ольга'),
    Teacher(id: 'teacher-6', firstName: 'Сергей', lastName: 'Кузнецов', fullName: 'Кузнецов Сергей'),
    Teacher(id: 'teacher-7', firstName: 'Татьяна', lastName: 'Павлова', fullName: 'Павлова Татьяна'),
    Teacher(id: 'teacher-8', firstName: 'Игорь', lastName: 'Семенов', fullName: 'Семенов Игорь'),
  ];
}
