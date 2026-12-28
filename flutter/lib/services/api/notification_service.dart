import 'package:dio/dio.dart';
import '../notifications/push_notification_service.dart';

typedef NotificationPage = ({List<FormattedNotification> items, int unreadCount});

class NotificationService {
  const NotificationService(this._dio);
  final Dio _dio;

  static const pageSize = 50;

  Future<NotificationPage> getPage({int offset = 0}) async {
    final response = await _dio.get<Map<String, dynamic>>(
      '/notifications',
      queryParameters: {'limit': pageSize, 'offset': offset},
    );
    final data = response.data!['data'] as Map<String, dynamic>;
    return (
      items: [
        for (final item in data['notifications'] as List)
          FormattedNotification.fromJson(item as Map<String, dynamic>),
      ],
      unreadCount: data['unreadCount'] as int,
    );
  }

  Future<void> markAsRead(String id) => _dio.patch<void>('/notifications/$id/read');

  Future<void> markAllAsRead() => _dio.patch<void>('/notifications/read-all');
}
