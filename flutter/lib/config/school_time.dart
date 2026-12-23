import 'package:clock/clock.dart';

DateTime schoolNow() => clock.now().toUtc().add(const Duration(hours: 3));
String schoolDate() => schoolNow().toIso8601String().split('T').first;
