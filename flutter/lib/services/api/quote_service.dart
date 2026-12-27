import 'package:dio/dio.dart';
import '../../models/api_models.dart';

/// «Мысль дня»: цитату для пользователя на сегодня выбирает сервер.
class QuoteService {
  const QuoteService(this._dio);
  final Dio _dio;

  /// null — администрация ещё не добавила ни одной цитаты.
  Future<Quote?> getToday() async {
    final response = await _dio.get<Map<String, dynamic>>('/quotes/today');
    final data = response.data?['data'];
    return data == null ? null : Quote.fromJson(data as Map<String, dynamic>);
  }
}
