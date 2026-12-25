import 'package:dio/dio.dart';
import '../../models/api_models.dart';
import '../diagnostics/app_log.dart';
import '../../config/api_config.dart';

class ScheduleService {
  late final Dio _dio;

  ScheduleService() {
    _dio = ApiConfig.createDio();
  }

 Future<Schedule> getScheduleByDate(String groupId, String date) async {
  try {
    final response = await _dio.get('/schedule/user/$groupId/$date');

    if (response.data == null) {
      throw Exception('Response data is null');
    }

    final responseData = response.data as Map<String, dynamic>;
    
    if (responseData['status'] == 'error') {
      throw Exception(responseData['error']?['message'] ?? 'Server error');
    }

    final dataField = responseData['data'];
    if (dataField == null) {
      // Возвращаем пустое расписание вместо ошибки
      return Schedule(
        id: 'empty-${DateTime.now().millisecondsSinceEpoch}',
        groupId: groupId,
        date: date,
        lessons: [],
      );
    }

    // 🔥 ПРОВЕРКА: Логируем перед парсингом

    final schedule = Schedule.fromJson(dataField as Map<String, dynamic>);

    // 🔥 ПРОВЕРКА: Логируем результат парсинга

    return schedule;
    
  } on DioException catch (e) {
    throw Exception('Schedule service error: ${e.message}');
  } catch (e, stackTrace) {
    AppLog.failure('schedule', e, stackTrace);
    throw Exception('Unexpected error: $e');
  }
}
  Future<Lesson> getLessonDetails(String lessonId) async {
    try {
      final response = await _dio.get('/schedule/$lessonId');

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

      return Lesson.fromJson(dataField as Map<String, dynamic>);
      
    } on DioException catch (e) {
      throw Exception('Lesson details error: ${e.message}');
    }
  }
}