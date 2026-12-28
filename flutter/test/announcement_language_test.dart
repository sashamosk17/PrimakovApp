import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/announcement_provider.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/screens/announcements_screen.dart';
import 'package:primakov_app/services/api/announcement_service.dart';

class _News extends AnnouncementService {
  @override
  Future<List<Announcement>> getAnnouncements() async =>
      [_from({'titleEn': 'Meeting', 'contentEn': 'Text'})];
}

Announcement _from(Map<String, dynamic> extra) => Announcement.fromJson({
      'id': '1',
      'title': 'Собрание',
      'content': 'Текст',
      'createdAt': '2026-12-01',
      ...extra,
    });

void main() {
  setUpAll(initializeDateFormatting);

  testWidgets('экран объявлений показывает перевод при английском языке', (tester) async {
    await tester.pumpWidget(ProviderScope(
      overrides: [
        announcementServiceProvider.overrideWithValue(_News()),
        userIdProvider.overrideWithValue('student'),
      ],
      // язык MaterialApp по умолчанию — en
      child: const MaterialApp(home: AnnouncementsScreen()),
    ));
    await tester.pumpAndSettle();

    expect(find.text('Meeting'), findsOneWidget);
    expect(find.text('Собрание'), findsNothing);
  });

  test('на английском показывает перевод', () {
    final item = _from({'titleEn': 'Meeting', 'contentEn': 'Text'}).localized('en');

    expect((item.title, item.content), ('Meeting', 'Text'));
  });

  test('без перевода и на русском показывает русский текст', () {
    final translated = _from({'titleEn': 'Meeting'});

    expect(translated.localized('ru').title, 'Собрание');
    expect(translated.localized('en').content, 'Текст');
    expect(_from({}).localized('en').title, 'Собрание');
  });
}
