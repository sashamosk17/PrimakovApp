import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../../../config/school_time.dart';
import '../../../models/api_models.dart';
import '../../../providers/boarding_provider.dart';

/// Сколько заявок видно до «Показать все»: ниже на экране ещё история отметок.
const _collapsedCount = 3;

/// «Мои заявки» на экране пансиона (BE-306).
class MyLeaveRequests extends ConsumerStatefulWidget {
  const MyLeaveRequests({super.key});

  @override
  ConsumerState<MyLeaveRequests> createState() => _MyLeaveRequestsState();
}

class _MyLeaveRequestsState extends ConsumerState<MyLeaveRequests> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final secondary = isDark ? AppColors.darkTextSecondary : AppColors.secondary;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            loc.translate('myLeaves'),
            style: TextStyle(
              fontFamily: 'Manrope',
              fontSize: 18,
              fontWeight: FontWeight.w800,
              letterSpacing: -0.3,
              color: isDark ? AppColors.darkTextPrimary : AppColors.onSurface,
            ),
          ),
        ),
        const SizedBox(height: 12),
        ...ref.watch(myLeavesProvider).when(
              loading: () => const [
                _Card(child: Center(child: CircularProgressIndicator())),
              ],
              error: (_, __) => [
                _Card(
                  child: Column(
                    children: [
                      Text(loc.loadFailed, textAlign: TextAlign.center, style: TextStyle(color: secondary)),
                      TextButton(
                        onPressed: () => ref.read(myLeavesProvider.notifier).load(showLoading: true),
                        child: Text(loc.retry),
                      ),
                    ],
                  ),
                ),
              ],
              data: (leaves) => _list(loc, leaves, secondary),
            ),
      ],
    );
  }

  List<Widget> _list(AppLocalizations loc, List<WeekendLeaveRequestItem> leaves, Color secondary) {
    if (leaves.isEmpty) {
      return [
        _Card(child: Text(loc.translate('myLeavesEmpty'), style: TextStyle(color: secondary))),
      ];
    }
    return [
      for (final leave in _expanded ? leaves : leaves.take(_collapsedCount)) _LeaveCard(key: ValueKey(leave.id), leave: leave),
      if (leaves.length > _collapsedCount)
        TextButton(
          onPressed: () => setState(() => _expanded = !_expanded),
          child: Text(
            _expanded ? loc.translate('myLeavesLess') : loc.translate('myLeavesAll').replaceFirst('{n}', '${leaves.length}'),
          ),
        ),
    ];
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isDark ? AppColors.darkBackgroundSecondary : AppColors.surfaceContainerLowest,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder),
      ),
      child: child,
    );
  }
}

class _LeaveCard extends StatelessWidget {
  const _LeaveCard({super.key, required this.leave});

  final WeekendLeaveRequestItem leave;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final lang = Localizations.localeOf(context).languageCode;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primary = isDark ? AppColors.darkTextPrimary : AppColors.onSurface;
    final details = TextStyle(fontFamily: 'Manrope', fontSize: 12, color: isDark ? AppColors.darkTextSecondary : AppColors.secondary);
    final createdAt = leave.createdAt;
    final hint = switch (leave.status) {
      'PENDING' => 'leaveHintPending',
      'REJECTED' => 'leaveHintRejected',
      'EXPIRED' => 'leaveHintExpired',
      _ => null,
    };

    return _Card(
      child: MergeSemantics(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _StatusPill(status: leave.status),
            const SizedBox(height: 6),
            Text(
              '${_moment(leave.departureDate, lang)} — ${_moment(leave.returnDate, lang)}',
              style: TextStyle(fontFamily: 'Manrope', fontSize: 15, fontWeight: FontWeight.w800, color: primary),
            ),
            const SizedBox(height: 4),
            Text(
              [
                loc.translate('leaveBy${leave.transportType}'),
                if (createdAt != null) loc.translate('leaveSentOn').replaceFirst('{date}', _day(createdAt, lang)),
              ].join(' · '),
              style: details,
            ),
            if (hint != null) ...[
              const SizedBox(height: 4),
              Text(loc.translate(hint), style: details),
            ],
          ],
        ),
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final (label, icon, accent, background) = switch (status) {
      'APPROVED' => (
          'leaveApproved',
          LucideIcons.checkCircle2,
          isDark ? const Color(0xFF81C784) : AppColors.pastelGreenIcon,
          isDark ? AppColors.darkPastelGreen : AppColors.pastelGreen,
        ),
      'REJECTED' => (
          'leaveRejected',
          LucideIcons.xCircle,
          isDark ? AppColors.darkError : AppColors.error,
          isDark ? AppColors.darkPastelRed : AppColors.pastelRed,
        ),
      'EXPIRED' => (
          'leaveExpired',
          LucideIcons.timer,
          isDark ? AppColors.darkOnSurfaceVariant : AppColors.onSurfaceVariant,
          isDark ? AppColors.darkSurfaceContainerHigh : AppColors.surfaceContainerHigh,
        ),
      _ => (
          'leavePending',
          LucideIcons.clock,
          isDark ? const Color(0xFFFFB74D) : AppColors.pastelAmberIcon,
          isDark ? AppColors.darkPastelAmber : AppColors.pastelAmber,
        ),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(12)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: accent),
          const SizedBox(width: 5),
          Flexible(
            child: Text(
              AppLocalizations.of(context).translate(label),
              style: TextStyle(
                fontFamily: 'Manrope',
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: isDark ? AppColors.darkTextPrimary : AppColors.onSurface,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

String _day(String value, String lang) {
  final date = schoolMoment(value);
  if (date == null) return value;
  return DateFormat(date.year == schoolNow().year ? 'MMMd' : 'yMMMd', lang).format(date);
}

String _moment(String value, String lang) {
  final date = schoolMoment(value);
  // Дата без времени — выезд на весь день
  if (date == null || !value.contains(':')) return _day(value, lang);
  return '${_day(value, lang)}, ${DateFormat('HH:mm').format(date)}';
}
