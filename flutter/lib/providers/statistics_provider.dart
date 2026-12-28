import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';
import '../config/school_time.dart';
import '../services/api/statistics_service.dart';
import 'session_client_provider.dart';

final statisticsServiceProvider = Provider<StatisticsService>((ref) => StatisticsService(ref.watch(sessionClientProvider)));

final teachingStatisticsProvider = FutureProvider.autoDispose.family<TeachingStatistics, TeachingFilter>(
    (ref, filter) => ref.watch(statisticsServiceProvider).getTeaching(filter, schoolDate()));

typedef FileSharer = Future<void> Function(Uint8List bytes, {required String name, required String mimeType});

/// Системное окно «Поделиться»: там же файл можно сохранить.
final fileSharerProvider = Provider<FileSharer>((_) => (bytes, {required name, required mimeType}) async {
      await SharePlus.instance.share(ShareParams(
        files: [XFile.fromData(bytes, mimeType: mimeType)],
        fileNameOverrides: [name],
      ));
    });
