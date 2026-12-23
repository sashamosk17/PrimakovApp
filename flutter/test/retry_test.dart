import 'package:flutter_test/flutter_test.dart';
import 'package:dio/dio.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/services/api/announcement_service.dart';
import 'package:primakov_app/providers/announcement_provider.dart';
import 'package:primakov_app/providers/deadline_provider.dart';
import 'package:primakov_app/providers/story_provider.dart';
import 'package:primakov_app/providers/rating_provider.dart';

class Feed implements AnnouncementService {
  int? status;
  @override
  Future<List<Announcement>> getAnnouncements() async {
    final request = RequestOptions();
    if (status != null)
      throw DioException(
          requestOptions: request,
          response: Response(requestOptions: request, statusCode: status));
    return [];
  }

  @override
  Future<Announcement> getAnnouncementByCategory(String category) =>
      throw UnimplementedError();
}

void main() {
  test('retry clears 503 before and after empty success', () async {
    final feed = Feed()..status = 503;
    final notifier = AnnouncementNotifier(feed);
    await notifier.fetchAnnouncements();
    expect(notifier.state.error, isNot(contains('Exception')));
    feed.status = 429;
    await notifier.fetchAnnouncements();
    expect(notifier.state.error, contains('минуту'));
    feed.status = null;
    final retry = notifier.fetchAnnouncements();
    expect(notifier.state.error, isNull);
    await retry;
    expect(notifier.state.error, isNull);
    expect(notifier.state.items, isEmpty);
  });
  test('other retry states clear stale error', () {
    expect(const StoryState(error: 'old').copyWith(error: null).error, isNull);
    expect(
        const DeadlineState(error: 'old').copyWith(error: null).error, isNull);
    expect(const RatingState(error: 'old').copyWith(error: null).error, isNull);
  });
}
