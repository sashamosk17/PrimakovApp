import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/school_time.dart';

final schoolDayProvider = Provider<String>((ref) {
  final now = schoolNow();
  final next = DateTime.utc(now.year, now.month, now.day + 1);
  final timer = Timer(next.difference(now), ref.invalidateSelf);
  ref.onDispose(timer.cancel);
  return schoolDate();
});
