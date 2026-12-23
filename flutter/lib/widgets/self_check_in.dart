import '../config/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/boarding_provider.dart';

final checkInPendingProvider = StateProvider<bool>((ref) {
  ref.watch(boardingProvider.notifier);
  return false;
});

Future<void> selfCheckIn(BuildContext context, WidgetRef ref) async {
  final pending = ref.read(checkInPendingProvider.notifier);
  if (pending.state) return;
  pending.state = true;
  final notifier = ref.read(boardingProvider.notifier);
  final ok = await notifier.submitCheckIn(notes: 'Самоотметка');
  if (!notifier.mounted) return;
  pending.state = false;
  if (!context.mounted) return;
  final loc = AppLocalizations.of(context);
  ScaffoldMessenger.of(context).showSnackBar(SnackBar(
    content: Text(loc.translate(ok ? 'selfCheckSuccess' : 'selfCheckFailed')),
  ));
}
