import 'package:dio/dio.dart';
import '../../models/api_models.dart';
import '../../config/api_config.dart';

class StoryService {
  late final Dio _dio;

  StoryService() {
    _dio = ApiConfig.createDio();
  }

  Future<List<Story>> getAllStories() async {
    try {
      final response = await _dio.get('/stories');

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
        final stories = dataField
            .map((e) => Story.fromJson(e as Map<String, dynamic>))
            .toList();
        return stories;
      } else {
        return [];
      }
      
    } on DioException catch (e) {
      throw Exception('Stories service error: ${e.message}');
    }
  }

  Future<void> markStoryAsViewed(String storyId) async {
    try {
      await _dio.post('/stories/$storyId/view');
    } on DioException catch (e) {
      throw Exception('Mark story viewed error: ${e.message}');
    }
  }

  /// Повтор безопасен: сервер хранит не больше одного лайка от пользователя.
  Future<void> setStoryLike(String storyId, {required bool liked}) async {
    final path = '/stories/$storyId/like';
    try {
      await (liked ? _dio.put(path) : _dio.delete(path));
    } on DioException catch (e) {
      throw Exception('Story like error: ${e.message}');
    }
  }
}