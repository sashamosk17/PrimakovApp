import 'package:clock/clock.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../../../models/api_models.dart';
import '../../../providers/deadline_provider.dart';
import '../deadline_screen.dart';
import 'profile_section.dart';

/// Сводка по дедлайнам ученика; считается из того же списка, что и экран дедлайнов.
class DeadlinesSummary extends ConsumerWidget {
  const DeadlinesSummary({super.key, required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final loc = AppLocalizations.of(context);
    final state = ref.watch(deadlineProvider);
    final now = clock.now();
    bool isLate(Deadline d) => d.dueAt?.isBefore(now) ?? false;

    final open = state.items.where((d) => d.status != DeadlineStatus.COMPLETED);
    final overdue = open.where(isLate).length;
    final upcoming = open.where((d) => !isLate(d)).toList();
    final next = upcoming.where((d) => d.dueAt != null).fold<Deadline?>(
          null,
          (nearest, d) => nearest == null || d.dueAt!.isBefore(nearest.dueAt!) ? d : nearest,
        );
    // Нет данных — прочерк, а не ноль
    final isUnknown = state.items.isEmpty && (state.isLoading || state.error != null);
    String count(int value) => isUnknown ? '—' : '$value';

    return ProfileSection(
      title: loc.deadlines,
      children: [
        _Numbers([
          (count(upcoming.length), loc.translate('deadlinesDue'), false),
          (count(overdue), loc.translate('deadlinesLate'), overdue > 0),
          (count(state.items.length - open.length), loc.translate('deadlinesHandedIn'), false),
        ]),
        if (state.items.isEmpty && state.error != null)
          ProfileNavRow(
            icon: LucideIcons.refreshCw,
            title: loc.retry,
            subtitle: loc.loadFailed,
            onTap: onRetry,
          )
        else
          ProfileNavRow(
            icon: LucideIcons.clock,
            title: next?.title ?? loc.translate('deadlinesOpenAll'),
            subtitle: next == null
                ? null
                : '${loc.translate('deadlinesNext')} — '
                    '${DateFormat(loc.locale.languageCode == 'en' ? 'MMMM d' : 'd MMMM', loc.locale.languageCode).format(next.dueAt!)}',
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const DeadlineScreen())),
          ),
      ],
    );
  }
}

class _Numbers extends StatelessWidget {
  const _Numbers(this.items);

  /// Число, подпись, выделить ли как ошибку.
  final List<(String, String, bool)> items;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    // Крупный шрифт: три подписи в ряд не помещаются
    final isLarge = MediaQuery.textScalerOf(context).scale(12) > 16;

    Widget cell((String, String, bool) item) {
      final (value, label, isAlert) = item;
      final number = Text(
        value,
        style: TextStyle(
          fontFamily: 'Manrope',
          fontSize: 26,
          fontWeight: FontWeight.w700,
          color: isAlert ? scheme.error : scheme.onSurface,
        ),
      );
      final caption = Text(
        label,
        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: scheme.onSurfaceVariant),
      );
      return MergeSemantics(
        child: isLarge
            ? Row(children: [Expanded(child: caption), const SizedBox(width: 12), number])
            : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [number, caption]),
      );
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
      child: isLarge
          ? Column(children: items.map(cell).toList())
          : Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [for (final item in items) Expanded(child: cell(item))],
            ),
    );
  }
}
