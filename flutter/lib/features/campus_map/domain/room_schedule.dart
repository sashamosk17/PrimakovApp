/// Занятия в кабинете: ответ `GET /rooms/:id/schedule`. Дни — календарные, по часам гимназии.
class RoomLesson {
  const RoomLesson({required this.subject, required this.start, required this.end, this.teacher, this.group});

  factory RoomLesson.fromJson(Map<String, dynamic> json) => RoomLesson(
        subject: json['subject'] as String,
        start: json['startTime'] as String,
        end: json['endTime'] as String,
        teacher: json['teacherName'] as String?,
        group: json['groupName'] as String?,
      );

  final String subject;
  final String start;
  final String end;
  final String? teacher;
  final String? group;
}

class RoomDay {
  const RoomDay({required this.date, required this.hasSchedule, required this.lessons});

  factory RoomDay.fromJson(Map<String, dynamic> json) => RoomDay(
        date: DateTime.parse('${json['date']}T00:00:00Z'),
        hasSchedule: json['hasSchedule'] == true,
        lessons: [for (final l in json['lessons'] as List) RoomLesson.fromJson(l as Map<String, dynamic>)],
      );

  /// UTC-полночь.
  final DateTime date;

  /// false — расписания на этот день нет вовсе: это не то же, что день без занятий.
  final bool hasSchedule;
  final List<RoomLesson> lessons;
}

class RoomWeek {
  const RoomWeek({required this.isOwnOnly, required this.days});

  factory RoomWeek.fromJson(Map<String, dynamic> json) =>
      RoomWeek(isOwnOnly: json['scope'] != 'all', days: [for (final d in json['days'] as List) RoomDay.fromJson(d as Map<String, dynamic>)]);

  /// Ученику видны только занятия его класса: о занятости кабинета они не говорят.
  final bool isOwnOnly;
  final List<RoomDay> days;

  RoomDay? day(DateTime date) => days.where((d) => d.date == date).firstOrNull;
}

/// Сегодня по часам гимназии (Москва, UTC+3 без перевода стрелок), а не телефона.
DateTime schoolToday(DateTime now) {
  final moscow = now.toUtc().add(const Duration(hours: 3));
  return DateTime.utc(moscow.year, moscow.month, moscow.day);
}

DateTime mondayOf(DateTime day) => day.subtract(Duration(days: day.weekday - 1));
