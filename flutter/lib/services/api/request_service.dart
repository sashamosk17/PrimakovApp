import 'package:dio/dio.dart';
import '../../models/api_models.dart';

class RequestService {
  final Dio _dio;

  RequestService(this._dio);

  Future<SupportRequest> createRequest({
    required String title,
    required String description,
    required RequestType type,
    RequestPriority priority = RequestPriority.LOW,
    String? roomId,
  }) async {
    final response = await _dio.post('/requests', data: {
      'title': title,
      'description': description,
      'type': type.name,
      'priority': priority.name,
      if (roomId != null) 'roomId': roomId,
    });

    final apiResponse = ApiResponse<Map<String, dynamic>>.fromJson(
      response.data,
      (data) => data as Map<String, dynamic>,
    );

    if (apiResponse.isSuccess && apiResponse.data != null) {
      return SupportRequest.fromJson(apiResponse.data!);
    }
    throw Exception(
        apiResponse.error?['message'] ?? 'Failed to create request');
  }

  Future<List<String>> getComments(String id) async {
    final response =
        await _dio.get('/requests/${Uri.encodeComponent(id)}/comments');
    final body = response.data as Map<String, dynamic>;
    if (body['status'] != 'success') throw const FormatException();
    return [for (final entry in body['data'] as List) entry['text'] as String];
  }

  Future<List<SupportRequest>> getUserRequests(
      {int offset = 0, int limit = 50}) async {
    final response = await _dio
        .get('/requests', queryParameters: {'limit': limit, 'offset': offset});
    final apiResponse = ApiResponse<List<dynamic>>.fromJson(
      response.data,
      (data) => data as List<dynamic>,
    );

    if (apiResponse.isSuccess && apiResponse.data != null) {
      return apiResponse.data!
          .map((json) => SupportRequest.fromJson(json as Map<String, dynamic>))
          .toList();
    }
    throw Exception(
        apiResponse.error?['message'] ?? 'Failed to load user requests');
  }

  Future<List<SupportRequest>> getAssignedRequests() async {
    final response = await _dio.get('/requests/assigned');
    final apiResponse = ApiResponse<List<dynamic>>.fromJson(
      response.data,
      (data) => data as List<dynamic>,
    );

    if (apiResponse.isSuccess && apiResponse.data != null) {
      return apiResponse.data!
          .map((json) => SupportRequest.fromJson(json as Map<String, dynamic>))
          .toList();
    }
    throw Exception(
        apiResponse.error?['message'] ?? 'Failed to load assigned requests');
  }

  Future<void> updateRequestStatus(String requestId, RequestStatus status,
      {String? notes}) async {
    final response = await _dio.patch('/requests/$requestId/status', data: {
      'status': status.name,
      if (notes != null) 'notes': notes,
    });

    final apiResponse = ApiResponse<dynamic>.fromJson(
      response.data,
      (data) => data,
    );

    if (apiResponse.isError) {
      throw Exception(
          apiResponse.error?['message'] ?? 'Failed to update request status');
    }
  }
}
