import 'package:dio/dio.dart';
import '../../models/api_models.dart';
import '../../config/api_config.dart';

class AnnouncementService {
  late final Dio _dio;

  AnnouncementService() {
    _dio = ApiConfig.createDio();
  }

  Future<List<Announcement>> getAnnouncements() async {
    try {
      final response = await _dio.get('/announcements');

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
        final announcements = dataField
            .map((e) => Announcement.fromJson(e as Map<String, dynamic>))
            .toList();
        return announcements;
      } else {
        return [];
      }

    } on DioException {
      rethrow;
    }
  }

  Future<Announcement> getAnnouncementByCategory(String category) async {
    try {
      final response = await _dio.get('/announcements/category/$category');

      if (response.data == null) {
        throw Exception('Response data is null');
      }

      final responseData = response.data as Map<String, dynamic>;
      
      if (responseData['status'] == 'error') {
        throw Exception(responseData['error']?['message'] ?? 'Server error');
      }

      final dataField = responseData['data'];
      if (dataField == null) {
        throw Exception('Data field is null');
      }

      return Announcement.fromJson(dataField as Map<String, dynamic>);
      
    } on DioException {
      rethrow;
    }
  }
}
