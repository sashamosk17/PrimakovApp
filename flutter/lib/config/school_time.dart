import 'package:clock/clock.dart';

DateTime schoolNow() => clock.now().toUtc().add(const Duration(hours: 3));
String schoolDate() => schoolNow().toIso8601String().split('T').first;

/// Московское время по строке сервера: без смещения она уже московская. Неразбираемая — null.
DateTime? schoolMoment(String value) {
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return null;
  // Строку со смещением DateTime.parse приводит к UTC
  return parsed.isUtc ? parsed.add(const Duration(hours: 3)) : parsed;
}

/// Ближайший выезд на выходные: пятница 17:30 — воскресенье 21:00 по Москве.
(DateTime, DateTime) nextWeekend() {
  final now = schoolNow();
  DateTime friday(int weeks) => DateTime.utc(now.year, now.month, now.day + (DateTime.friday - now.weekday) % 7 + weeks * 7, 17, 30);
  final departure = friday(0).isAfter(now) ? friday(0) : friday(1);
  return (departure, DateTime.utc(departure.year, departure.month, departure.day + 2, 21));
}
