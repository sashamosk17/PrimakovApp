import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/screens/main/home_screen.dart';

void main() {
  final lesson = Lesson(
      id: '1',
      subject: 'Math',
      teacherId: 't',
      startTime: '08:30',
      endTime: '09:15',
      room: '1',
      floor: 1,
      hasHomework: false);
  test('the last lesson is current until its end, never next after school', () {
    expect(lessonAt([lesson], 509), lesson);
    expect(lessonAt([lesson], 510), lesson);
    expect(lessonAt([lesson], 554), lesson);
    expect(lessonAt([lesson], 555), isNull);
    expect(lessonAt([lesson], 1200), isNull);
  });
}
