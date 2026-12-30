import '../../config/app_localizations.dart';
import '../../widgets/self_check_in.dart';
import 'dart:ui';
import 'package:intl/intl.dart';
import '../../config/school_time.dart';
import 'boarding/my_leave_requests.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/app_colors.dart';
import '../../config/app_spacing.dart';
import '../../providers/boarding_provider.dart';
import 'package:lucide_icons/lucide_icons.dart';

class BoardingScreen extends ConsumerStatefulWidget {
  const BoardingScreen({Key? key}) : super(key: key);

  @override
  ConsumerState<BoardingScreen> createState() => _BoardingScreenState();
}

class _BoardingScreenState extends ConsumerState<BoardingScreen> {
  bool get _isCheckingIn=>ref.watch(checkInPendingProvider);

  void _showLeaveRequestModal(BuildContext context) {
    HapticFeedback.lightImpact();
    String transportType = 'SHUTTLE';
    final (departureDate, returnDate) = nextWeekend();
    final language = Localizations.localeOf(context).languageCode;
    String shown(DateTime date) => DateFormat('EE, d MMM, HH:mm', language).format(date);
    // Без смещения: сервер читает такое время как московское
    String sent(DateTime date) => DateFormat('yyyy-MM-ddTHH:mm').format(date);
    bool guardianConfirmed = true;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          final isDark = Theme.of(context).brightness == Brightness.dark;
          final sheetBg = isDark ? const Color(0xFF1E2024) : Colors.white;
          final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.onSurface;
          final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.secondary;

          return Container(
            decoration: BoxDecoration(
              color: sheetBg,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
            ),
            padding: EdgeInsets.fromLTRB(20, 16, 20, MediaQuery.of(ctx).viewInsets.bottom + 28),
            child: SingleChildScrollView(child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: isDark ? Colors.white24 : Colors.black12,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: AppColors.primary.withOpacity(0.12),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Icon(LucideIcons.calendar, color: AppColors.primary, size: 20),
                    ),
                    const SizedBox(width: 10),
                    Expanded(child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Weekend Leave Pass',
                          style: TextStyle(
                            fontFamily: 'Manrope',
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                            color: textPrimary,
                          ),
                        ),
                        Text(
                          'Заявление на выезд из пансиона на выходные',
                          style: TextStyle(fontSize: 12, color: textSecondary),
                        ),
                      ],
                    )),
                  ],
                ),
                const SizedBox(height: 18),

                // Transport Type Selection
                Text(
                  'Способ выезда:',
                  style: TextStyle(fontFamily: 'Manrope', fontSize: 12, fontWeight: FontWeight.bold, color: textSecondary),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    {'type': 'SHUTTLE', 'label': 'Шаттл гимназии', 'icon': LucideIcons.bus},
                    {'type': 'PARENTS', 'label': 'С родителями', 'icon': LucideIcons.users},
                    {'type': 'INDEPENDENT', 'label': 'Самостоятельно', 'icon': LucideIcons.footprints},
                  ].map((item) {
                    final isSel = transportType == item['type'];
                    return ChoiceChip(
                      avatar: Icon(item['icon'] as IconData, size: 16, color: isSel ? Colors.white : AppColors.primary),
                      label: Text(
                        item['label'] as String,
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: isSel ? Colors.white : textPrimary,
                        ),
                      ),
                      selected: isSel,
                      selectedColor: AppColors.primary,
                      backgroundColor: isDark ? const Color(0xFF2C2E33) : const Color(0xFFF1F3F6),
                      onSelected: (val) {
                        if (val) setModalState(() => transportType = item['type'] as String);
                      },
                    );
                  }).toList(),
                ),

                const SizedBox(height: 16),
                // Dates preview
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: isDark ? const Color(0xFF282A30) : const Color(0xFFF7F8FA),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Выезд:', style: TextStyle(fontSize: 11, color: textSecondary)),
                          Text(shown(departureDate), style: TextStyle(fontFamily: 'Manrope', fontWeight: FontWeight.bold, color: textPrimary)),
                        ],
                      )),
                      const Icon(LucideIcons.arrowRight, size: 16, color: Colors.grey),
                      Expanded(child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text('Возвращение:', style: TextStyle(fontSize: 11, color: textSecondary)),
                          Text(shown(returnDate), textAlign: TextAlign.end, style: TextStyle(fontFamily: 'Manrope', fontWeight: FontWeight.bold, color: textPrimary)),
                        ],
                      )),
                    ],
                  ),
                ),

                const SizedBox(height: 12),
                // Guardian confirmation switch
                Row(
                  children: [
                    Checkbox(
                      value: guardianConfirmed,
                      activeColor: AppColors.primary,
                      onChanged: (val) {
                        setModalState(() => guardianConfirmed = val ?? false);
                      },
                    ),
                    Expanded(
                      child: Text(
                        'Согласие родителей / законных представителей получено',
                        style: TextStyle(fontFamily: 'Manrope', fontSize: 12, color: textPrimary),
                      ),
                    ),
                  ],
                ),

                const SizedBox(height: 18),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      // Свои отступы: отступы темы (16) срезали надпись
                      minimumSize: const Size.fromHeight(48),
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                      elevation: 0,
                    ),
                    onPressed: () async {
                      Navigator.of(ctx).pop();
                      final result = await ref.read(myLeavesProvider.notifier).submit(
                        departureDate: sent(departureDate),
                        returnDate: sent(returnDate),
                        transportType: transportType,
                        guardianConfirmed: guardianConfirmed,
                      );

                      if (!mounted) return;
                      if (result == LeaveSubmitResult.sent) {
                        HapticFeedback.mediumImpact();
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: const Text('Заявление на выезд успешно подано воспитателю!'),
                            backgroundColor: const Color(0xFF2E7D32),
                            behavior: SnackBarBehavior.floating,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                        );
                      } else {
                        final key = result == LeaveSubmitResult.conflict ? 'leaveConflict' : 'leaveNotSent';
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text(AppLocalizations.of(context).translate(key)), behavior: SnackBarBehavior.floating),
                        );
                      }
                    },
                    child: const Text(
                      'Подать заявление на выезд',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontFamily: 'Manrope', fontWeight: FontWeight.bold, fontSize: 14, color: Colors.white),
                    ),
                  ),
                ),
              ],
            )),
          );
        },
      ),
    );
  }

  Future<void> _performCheckIn()=>selfCheckIn(context,ref);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final scaffoldBg = isDark ? AppColors.darkBackgroundPrimary : AppColors.surface;
    final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.onSurface;
    final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.secondary;
    final cardBg = isDark ? AppColors.darkBackgroundSecondary : AppColors.surfaceContainerLowest;

    final boardingAsync = ref.watch(boardingProvider);

    return Scaffold(
      backgroundColor: scaffoldBg,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        centerTitle: false,
        title: Text(
          'Пансион Примакова',
          style: TextStyle(
            fontFamily: 'Manrope',
            fontSize: 22,
            fontWeight: FontWeight.w800,
            color: textPrimary,
            letterSpacing: -0.5,
          ),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: IconButton(
              onPressed: () => _showLeaveRequestModal(context),
              tooltip: 'Оформить выезд',
              icon: Container(
                padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(
                  color: AppColors.primary.withOpacity(0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(LucideIcons.ticket, color: AppColors.primary, size: 20),
              ),
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: RefreshIndicator(
          color: AppColors.primary,
          onRefresh: () async {
            await Future.wait([
              ref.read(boardingProvider.notifier).loadStatus(),
              ref.read(myLeavesProvider.notifier).load(),
            ]);
          },
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            children: [
              // Evening Check-in Hero Bento Card
              _buildEveningCheckInCard(isDark),

              const SizedBox(height: 18),

              // Weekend Leave Pass Action Card
              _buildLeavePassPromoCard(isDark, cardBg, textPrimary, textSecondary),

              const SizedBox(height: 24),

              const MyLeaveRequests(),

              const SizedBox(height: 16),

              // Status and History Section
              Text(
                'История и статус пансионера',
                style: TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: textPrimary,
                  letterSpacing: -0.3,
                ),
              ),
              const SizedBox(height: 12),

              boardingAsync.when(
                loading: () => const Center(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: CircularProgressIndicator(color: AppColors.primary),
                  ),
                ),
                error: (_, __) => Center(
                  child: Column(
                    children: [
                      Text(
                        AppLocalizations.of(context).loadFailed,
                        textAlign: TextAlign.center,
                        style: TextStyle(color: textSecondary),
                      ),
                      TextButton(
                        onPressed: () => ref.read(boardingProvider.notifier).loadStatus(),
                        child: Text(AppLocalizations.of(context).retry),
                      ),
                    ],
                  ),
                ),
                data: (statusData) {
                  final recent = statusData.recentCheckIns;
                  if (recent.isEmpty) {
                    return Container(
                      padding: const EdgeInsets.all(24),
                      decoration: BoxDecoration(
                        color: cardBg,
                        borderRadius: BorderRadius.circular(18),
                      ),
                      child: Center(
                        child: Text(
                          'Записей вечерней переклички пока нет',
                          style: TextStyle(fontFamily: 'Manrope', color: textSecondary),
                        ),
                      ),
                    );
                  }

                  return Column(
                    children: recent.map((item) {
                      final isPresent = item.status == 'PRESENT';
                      final color = isPresent ? const Color(0xFF2E7D32) : const Color(0xFFF57C00);

                      return Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: cardBg,
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(
                            color: isDark ? Colors.white.withOpacity(0.06) : Colors.black.withOpacity(0.05),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.all(8),
                                  decoration: BoxDecoration(
                                    color: color.withOpacity(0.12),
                                    shape: BoxShape.circle,
                                  ),
                                  child: Icon(
                                    isPresent ? LucideIcons.checkCircle2 : LucideIcons.clock,
                                    color: color,
                                    size: 18,
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      item.notes ?? 'Вечерний чекин',
                                      style: TextStyle(
                                        fontFamily: 'Manrope',
                                        fontSize: 13,
                                        fontWeight: FontWeight.w700,
                                        color: textPrimary,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      item.checkInTime.replaceFirst('T', ' ').split('.')[0],
                                      style: TextStyle(
                                        fontFamily: 'Manrope',
                                        fontSize: 11,
                                        color: textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: color.withOpacity(0.12),
                                borderRadius: BorderRadius.circular(AppSpacing.radiusPill),
                              ),
                              child: Text(
                                isPresent ? 'В КОРПУСЕ' : item.status,
                                style: TextStyle(
                                  fontFamily: 'Manrope',
                                  fontSize: 10,
                                  fontWeight: FontWeight.w900,
                                  color: color,
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildEveningCheckInCard(bool isDark) {
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        gradient: LinearGradient(
          colors: isDark
              ? [const Color(0xFF1B2330), const Color(0xFF14171C)]
              : [const Color(0xFF1E88E5), const Color(0xFF1565C0)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.white.withOpacity(0.18),
                  borderRadius: BorderRadius.circular(AppSpacing.radiusPill),
                ),
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(LucideIcons.moon, color: Colors.white, size: 12),
                    SizedBox(width: 4),
                    Flexible(child: Text(
                      '21:00 Вечерний Check-in',
                      style: TextStyle(fontFamily: 'Manrope', color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold),
                    )),
                  ],
                ),
              )),
              const Icon(LucideIcons.shield, color: Colors.white70, size: 20),
            ],
          ),
          const SizedBox(height: 14),
          const Text(
            'Кампус «Раздоры»',
            style: TextStyle(
              fontFamily: 'Manrope',
              fontSize: 22,
              fontWeight: FontWeight.w900,
              color: Colors.white,
            ),
          ),
          const SizedBox(height: 4),
          const Text(
            'Самоотметка до 21:30. Геолокация не проверяется.',
            style: TextStyle(
              fontFamily: 'Manrope',
              fontSize: 12,
              color: Colors.white70,
            ),
          ),
          const SizedBox(height: 18),

          SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed: _isCheckingIn ? null : _performCheckIn,
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.white,
                foregroundColor: const Color(0xFF1565C0),
                // Свои отступы: отступы темы (16) срезали надпись
                minimumSize: const Size.fromHeight(48),
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                elevation: 0,
              ),
              icon: _isCheckingIn
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF1565C0)),
                    )
                  : const Icon(LucideIcons.checkCheck, size: 20, color: Color(0xFF1565C0)),
              label: Text(
                AppLocalizations.of(context).translate(_isCheckingIn ? 'loading' : 'imInCampus'),
                style: const TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 14,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF1565C0),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLeavePassPromoCard(bool isDark, Color cardBg, Color textPrimary, Color textSecondary) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        border: Border.all(color: isDark ? Colors.white.withOpacity(0.06) : Colors.black.withOpacity(0.05)),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppColors.primary.withOpacity(0.12),
              borderRadius: BorderRadius.circular(16),
            ),
            child: const Icon(LucideIcons.car, color: AppColors.primary, size: 24),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Weekend Leave Pass',
                  style: TextStyle(
                    fontFamily: 'Manrope',
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                    color: textPrimary,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  'Выезд домой на выходные (шатл / родители)',
                  style: TextStyle(fontSize: 12, color: textSecondary),
                ),
              ],
            ),
          ),
          ElevatedButton(
            onPressed: () => _showLeaveRequestModal(context),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.primary,
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              elevation: 0,
            ),
            child: const Text('Оформить', style: TextStyle(fontFamily: 'Manrope', fontWeight: FontWeight.bold, fontSize: 12)),
          ),
        ],
      ),
    );
  }
}

