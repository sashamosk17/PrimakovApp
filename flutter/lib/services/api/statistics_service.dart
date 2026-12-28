import 'dart:typed_data';

import 'package:dio/dio.dart';

/// Выбор учителя: последние [days] дней, класс и предмет (null — все).
typedef TeachingFilter = ({int days, String? group, String? subject});

class TeachingRow {
  const TeachingRow({required this.group, required this.subject, required this.lessons, required this.withHomework});

  TeachingRow.fromJson(Map<String, dynamic> json)
      : this(
          group: json['groupId'] as String,
          subject: json['subject'] as String,
          lessons: json['lessons'] as int,
          withHomework: json['withHomework'] as int,
        );

  final String group;
  final String subject;
  final int lessons;
  final int withHomework;
}

class TeachingStatistics {
  TeachingStatistics.fromJson(Map<String, dynamic> json)
      : groups = List<String>.from(json['options']['groups'] as List),
        subjects = List<String>.from(json['options']['subjects'] as List),
        rows = [for (final row in json['rows'] as List) TeachingRow.fromJson(row as Map<String, dynamic>)];

  final List<String> groups;
  final List<String> subjects;
  final List<TeachingRow> rows;

  int get lessons => rows.fold(0, (sum, row) => sum + row.lessons);
  int get withHomework => rows.fold(0, (sum, row) => sum + row.withHomework);
}

class StatisticsService {
  const StatisticsService(this._dio);
  final Dio _dio;

  /// [today] — школьный день, YYYY-MM-DD.
  Future<TeachingStatistics> getTeaching(TeachingFilter filter, String today) async {
    final response = await _dio.get<Map<String, dynamic>>('/statistics/teaching', queryParameters: _query(filter, today));
    return TeachingStatistics.fromJson(response.data!['data'] as Map<String, dynamic>);
  }

  /// [format] — xlsx или pdf; файл собирает сервер.
  Future<Uint8List> export(TeachingFilter filter, String today, {required String format, required String lang}) async {
    final response = await _dio.get<List<int>>(
      '/statistics/teaching/export',
      queryParameters: {..._query(filter, today), 'format': format, 'lang': lang},
      options: Options(responseType: ResponseType.bytes),
    );
    return Uint8List.fromList(response.data!);
  }

  Map<String, String> _query(TeachingFilter filter, String today) {
    final from = DateTime.parse('${today}T00:00:00Z').subtract(Duration(days: filter.days - 1));
    return {
      'from': from.toIso8601String().split('T').first,
      'to': today,
      if (filter.group != null) 'groupId': filter.group!,
      if (filter.subject != null) 'subject': filter.subject!,
    };
  }
}
