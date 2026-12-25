import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/providers/auth_provider.dart';
import 'package:primakov_app/services/cache/offline_cache_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Cache extends OfflineCacheService {
  _Cache({this.isBroken = false});

  final bool isBroken;
  int cleared = 0;

  @override
  Future<void> clearAll() async {
    cleared++;
    if (isBroken) throw StateError('диск недоступен');
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Future<void> logout(_Cache cache) async {
    SharedPreferences.setMockInitialValues({'auth_token': 'token', 'user_id': 'u1', 'user_role': 'STUDENT'});
    final container = ProviderContainer(overrides: [offlineCacheServiceProvider.overrideWithValue(cache)]);
    addTearDown(container.dispose);
    await container.read(authProvider.notifier).logout();
    expect(container.read(isAuthenticatedProvider), isFalse);
    expect((await SharedPreferences.getInstance()).getString('auth_token'), isNull);
  }

  test('выход стирает с устройства оценки, расписание и планы', () async {
    final cache = _Cache();
    await logout(cache);
    expect(cache.cleared, 1);
  });

  test('сбой хранилища не мешает выйти', () => logout(_Cache(isBroken: true)));
}
