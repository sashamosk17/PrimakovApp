import 'package:dio/dio.dart';
import '../../models/api_models.dart';
import '../diagnostics/app_log.dart';
import '../../config/api_config.dart';

class DeadlineService {
  final Dio _dio = ApiConfig.createDio();

  Future<List<Deadline>> getDeadlines(String userId, {String? status}) async {
    try {
      final queryParams = {'userId': userId};
      if (status != null) {
        queryParams['status'] = status;
      }

      final response = await _dio.get(
        '/deadlines',
        queryParameters: queryParams,
      );

      if (response.data == null) {
        return [];
      }

      final responseData = response.data as Map<String, dynamic>;
      
      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Server error');
      }

      final dataField = responseData['data'];
      if (dataField == null) {
        return [];
      }

      if (dataField is List) {
        final deadlines = dataField
            .map((e) => Deadline.fromJson(e as Map<String, dynamic>))
            .toList();
        return deadlines;
      } else {
        return [];
      }
      
    } on DioException catch (e) {
      throw Exception('Deadlines service error: ${e.message}');
    } catch (e, stack) {
      AppLog.failure('deadlines', e, stack);
      throw Exception('Unexpected error: $e');
    }
  }

  Future<Deadline> createDeadline(Deadline deadline) async {
    try {
      final payload = {
        'title': deadline.title,
        if (deadline.description.isNotEmpty) 'description': deadline.description,
        // Строку без смещения сервер прочитал бы как московское время
        if (deadline.dueDate case final date?) 'dueDate': DateTime.parse(date).toUtc().toIso8601String(),
        if (deadline.subject != null && deadline.subject!.isNotEmpty) 'subject': deadline.subject,
      };

      final response = await _dio.post(
        '/deadlines',
        data: payload,
      );

      if (response.data == null) {
        throw Exception('Server returned empty response');
      }

      final responseData = response.data as Map<String, dynamic>;
      
      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to create');
      }

      final dataField = responseData['data'];
      if (dataField == null) {
        throw Exception('Server returned null data');
      }

      return Deadline.fromJson(dataField as Map<String, dynamic>);
      
    } on DioException catch (e) {
      final msg = e.response?.data is Map
          ? (e.response!.data['error']?['message'] ?? e.response!.data['message'] ?? e.message)
          : e.message;
      throw Exception(msg ?? 'Create deadline error');
    }
  }

  /// Передаёт целевой статус: повтор запроса ничего не меняет.
  Future<void> setStatus(String deadlineId, DeadlineStatus status) async {
    try {
      final response = await _dio.patch(
        '/deadlines/$deadlineId/complete',
        data: {'status': status.name},
      );

      if (response.data == null) {
        return;
      }

      final responseData = response.data as Map<String, dynamic>;
      
      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Failed to complete');
      }

      return;
      
    } on DioException catch (e) {
      throw Exception('Complete deadline error: ${e.message}');
    }
  }
}