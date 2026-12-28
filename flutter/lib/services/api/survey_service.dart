import 'package:dio/dio.dart';
import '../../models/survey.dart';

class SurveyService {
  const SurveyService(this._dio);
  final Dio _dio;

  Future<List<OpenSurvey>> getOpen() => _get('/surveys/open', OpenSurvey.fromJson);

  Future<List<MySurveyResults>> getMyResults() => _get('/surveys/my-results', MySurveyResults.fromJson);

  /// [ratings]: null — «затрудняюсь ответить».
  Future<void> submit({
    required String surveyId,
    required String teacherId,
    required Map<String, int?> ratings,
    required Map<String, String> comments,
  }) =>
      _dio.post<void>('/surveys/$surveyId/forms', data: {
        'teacherId': teacherId,
        'answers': [
          for (final MapEntry(:key, :value) in ratings.entries) {'questionId': key, 'rating': value},
          for (final MapEntry(:key, :value) in comments.entries)
            if (value.trim().isNotEmpty) {'questionId': key, 'comment': value.trim()},
        ],
      });

  Future<List<T>> _get<T>(String path, T Function(Map<String, dynamic>) parse) async {
    final response = await _dio.get<Map<String, dynamic>>(path);
    return [for (final item in response.data!['data'] as List) parse(item as Map<String, dynamic>)];
  }
}
