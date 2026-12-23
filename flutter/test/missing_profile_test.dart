import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/screens/main/edit_profile_screen.dart';

void main() {
  test('missing statistics stay distinct from zero', () {
    expect(UserStats.fromJson({}).gpa, isNull);
    expect(UserStats.fromJson({}).attendanceRate, isNull);
    expect(UserStats.fromJson({'gpa': 0}).gpa, 0);
  });
  testWidgets('empty contacts are not prefilled', (tester) async {
    final user = User(
        id: '1',
        email: 'a@example.org',
        firstName: 'A',
        lastName: 'B',
        role: UserRole.STUDENT,
        isActive: true);
    await tester.pumpWidget(ProviderScope(
        overrides: [currentUserProvider.overrideWithValue(user)],
        child: const MaterialApp(home: EditProfileScreen())));
    expect(
        tester
            .widgetList<EditableText>(find.byType(EditableText))
            .map((e) => e.controller.text),
        ['a@example.org', 'A', 'B', '', '', '']);
  });
}
