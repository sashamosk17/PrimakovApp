import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/api_config.dart';
import 'auth_provider.dart';

final sessionClientProvider = Provider<Dio>((ref) {
  final client = ApiConfig.sessionClient(ref.watch(tokenProvider));
  ref.onDispose(() => client.close(force: true));
  return client;
});
