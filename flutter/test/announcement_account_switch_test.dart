import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/announcement_provider.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/services/api/announcement_service.dart';

class _FakeService extends AnnouncementService {
  @override
  Future<List<Announcement>> getAnnouncements() async => [
        Announcement.fromJson(const {
          'id': 'a1',
          'title': 'Педсовет',
          'content': 'Только учителям',
          'createdAt': '2026-12-01T00:00:00Z',
        }),
      ];
}

void main() {
  test('BE-275: объявления прежней учётки не достаются следующей', () async {
    final account = StateProvider<String?>((ref) => 'teacher-1');
    final container = ProviderContainer(overrides: [
      userIdProvider.overrideWith((ref) => ref.watch(account)),
      announcementServiceProvider.overrideWithValue(_FakeService()),
    ]);
    addTearDown(container.dispose);
    await container.read(announcementProvider.notifier).fetchAnnouncements();
    expect(container.read(announcementProvider).items, hasLength(1));

    container.read(account.notifier).state = 'student-1';

    expect(container.read(announcementProvider).items, isEmpty);
  });
}
