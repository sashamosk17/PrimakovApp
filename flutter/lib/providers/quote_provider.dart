import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/api_models.dart';
import '../services/api/quote_service.dart';
import 'school_day_provider.dart';
import 'session_client_provider.dart';

final quoteServiceProvider =
    Provider<QuoteService>((ref) => QuoteService(ref.watch(sessionClientProvider)));

/// Цитата на сегодня; с новым школьным днём и новой сессией запрашивается заново.
final quoteProvider = FutureProvider<Quote?>((ref) {
  ref.watch(schoolDayProvider);
  return ref.watch(quoteServiceProvider).getToday();
});
