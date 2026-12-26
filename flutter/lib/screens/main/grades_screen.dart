import 'dart:ui';
import '../../config/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/app_colors.dart';
import '../../config/app_spacing.dart';
import '../../models/grades.dart';
import '../../providers/grades_provider.dart';
import '../../widgets/soft_offline_badge.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'grades/grade_calculator_sheet.dart';

class GradesScreen extends ConsumerStatefulWidget {
  const GradesScreen({Key? key}) : super(key: key);

  @override
  ConsumerState<GradesScreen> createState() => _GradesScreenState();
}

class _GradesScreenState extends ConsumerState<GradesScreen> {
  String get _selectedPeriod=>ref.read(gradesProvider.notifier).currentPeriod;
  String _searchQuery = '';
  final TextEditingController _searchController = TextEditingController();

  final List<String> _periods = ['1 триместр', '2 триместр', '3 триместр', 'Итог'];

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _openGpaSimulator([SubjectGradeSummary? initialSubject]) {
    final summaries = ref.read(gradesProvider).asData?.value;
    if (summaries == null || summaries.isEmpty) return;
    HapticFeedback.lightImpact();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => GradeCalculatorSheet(
        initialSubject: initialSubject,
        allSummaries: summaries,
      ),
    );
  }

  Color _getGradeColor(int value) {
    switch (value) {
      case 5:
        return const Color(0xFF2E7D32); // Emerald
      case 4:
        return const Color(0xFF1E88E5); // Blue
      case 3:
        return const Color(0xFFF57C00); // Amber
      case 2:
      default:
        return const Color(0xFFBA1A1A); // Red
    }
  }

  String _formatWeightSuperscript(double weight) {
    if (weight == 1.0) return '';
    if (weight == 1.5) return '¹·⁵';
    if (weight == 2.0) return '²';
    return '^${weight.toString().replaceAll('.0', '')}';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final gradesAsync = ref.watch(gradesProvider);
    final notifier = ref.read(gradesProvider.notifier);

    final scaffoldBg = isDark ? AppColors.darkBackgroundPrimary : AppColors.surface;
    final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.onSurface;
    final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.secondary;
    final cardBg = isDark ? AppColors.darkBackgroundSecondary : AppColors.surfaceContainerLowest;

    return Scaffold(
      backgroundColor: scaffoldBg,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        centerTitle: false,
        title: Text(
          'Успеваемость',
          style: TextStyle(
            fontFamily: 'Manrope',
            fontSize: 24,
            fontWeight: FontWeight.w800,
            color: textPrimary,
            letterSpacing: -0.5,
          ),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: IconButton(
              key: const ValueKey('open-grade-calculator'),
              onPressed: gradesAsync.asData?.value.isNotEmpty == true
                  ? () => _openGpaSimulator() : null,
              tooltip: AppLocalizations.of(context).translate('gradeCalculator'),
              icon: Container(
                padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(
                  color: AppColors.primary.withOpacity(0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(
                  LucideIcons.calculator,
                  color: AppColors.primary,
                  size: 20,
                ),
              ),
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: RefreshIndicator(
          color: AppColors.primary,
          onRefresh: () async {
            await ref.read(gradesProvider.notifier).loadGrades(period: _selectedPeriod);
          },
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            children: [
              if (notifier.isServedFromCache) ...[
                SoftOfflineBadge(
                  lastUpdated: notifier.lastUpdated,
                  onRefresh: () {
                    ref.read(gradesProvider.notifier).loadGrades(period: _selectedPeriod);
                  },
                ),
                const SizedBox(height: 12),
              ],

              // Bento Header: Overall Academic GPA Summary Card
              _buildOverallGpaCard(isDark, notifier.overallGpa),

              const SizedBox(height: 16),

              // Period Switcher Pills
              _buildPeriodSwitcher(isDark),

              const SizedBox(height: 14),

              // Search Bar
              _buildSearchBar(isDark, textPrimary, textSecondary),

              const SizedBox(height: 16),

              // Subjects List
              gradesAsync.when(
                loading: () => const Center(
                  child: Padding(
                    padding: EdgeInsets.all(32),
                    child: CircularProgressIndicator(color: AppColors.primary),
                  ),
                ),
                error: (error, _) => Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: cardBg,
                    borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
                    border: Border.all(color: Colors.red.withOpacity(0.2)),
                  ),
                  child: Column(
                    children: [
                      const Icon(LucideIcons.cloudOff, size: 36, color: Colors.redAccent),
                      const SizedBox(height: 12),
                      Text(
                        'Не удалось загрузить ведомость оценок',
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontWeight: FontWeight.w700,
                          color: textPrimary,
                          fontSize: 15,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        AppLocalizations.of(context).translate('error'),
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 12,
                          color: textSecondary,
                        ),
                      ),
                      const SizedBox(height: 16),
                      ElevatedButton.icon(
                        onPressed: () {
                          ref.read(gradesProvider.notifier).loadGrades(period: _selectedPeriod);
                        },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.primary,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                        icon: const Icon(LucideIcons.refreshCw, size: 15, color: Colors.white),
                        label: const Text(
                          'Повторить попытку',
                          style: TextStyle(fontFamily: 'Manrope', fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                      ),
                    ],
                  ),
                ),
                data: (summaries) {
                  final filtered = summaries.where((s) {
                    if (_searchQuery.isEmpty) return true;
                    return s.subjectName.toLowerCase().contains(_searchQuery.toLowerCase());
                  }).toList();

                  if (filtered.isEmpty) {
                    return Center(
                      child: Padding(
                        padding: const EdgeInsets.all(32),
                        child: Text(
                          summaries.isEmpty ? 'Пока нет оценок' : 'По запросу ничего не найдено',
                          style: TextStyle(fontFamily: 'Manrope', color: textSecondary),
                        ),
                      ),
                    );
                  }

                  return Column(
                    children: filtered
                        .map((summary) => _buildSubjectCard(summary, isDark, textPrimary, textSecondary, cardBg))
                        .toList(),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildOverallGpaCard(bool isDark, double gpa) {
    String status = gpa > 0 ? 'Хорошист' : 'Нет данных';
    Color badgeColor = const Color(0xFF1E88E5);
    if (gpa >= 4.75) {
      status = 'Претендент на медаль';
      badgeColor = const Color(0xFF2E7D32);
    } else if (gpa >= 4.5) {
      status = 'Отличник';
      badgeColor = const Color(0xFF2E7D32);
    } else if (gpa < 3.5 && gpa > 0) {
      status = 'Требуется подтянуть';
      badgeColor = const Color(0xFFF57C00);
    }

    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        gradient: LinearGradient(
          colors: isDark
              ? [const Color(0xFF2B1111), const Color(0xFF1C1D1F)]
              : [const Color(0xFF8B0000), const Color(0xFFBA1A1A)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        boxShadow: [
          BoxShadow(
            color: (isDark ? Colors.black : AppColors.primary).withOpacity(0.25),
            blurRadius: 18,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Flexible(
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(0.18),
                      borderRadius: BorderRadius.circular(AppSpacing.radiusPill),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(LucideIcons.graduationCap, color: Colors.white, size: 13),
                        const SizedBox(width: 5),
                        Flexible(
                          child: Text(
                            _selectedPeriod,
                            style: const TextStyle(
                              fontFamily: 'Manrope',
                              color: Colors.white,
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
              ),
              const SizedBox(width: 8),
              // Status Badge
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: badgeColor.withOpacity(0.9),
                  borderRadius: BorderRadius.circular(AppSpacing.radiusPill),
                ),
                child: Text(
                  status,
                  style: const TextStyle(
                    fontFamily: 'Manrope',
                    color: Colors.white,
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Средневзвешенный балл',
                    style: TextStyle(
                      fontFamily: 'Manrope',
                      color: Colors.white70,
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    gpa > 0 ? gpa.toStringAsFixed(2) : '—',
                    style: const TextStyle(
                      fontFamily: 'Manrope',
                      color: Colors.white,
                      fontSize: 38,
                      fontWeight: FontWeight.w900,
                      letterSpacing: -1,
                    ),
                  ),
                ],
              )),
              InkWell(
                onTap: gpa > 0 ? () => _openGpaSimulator() : null,
                borderRadius: BorderRadius.circular(16),
                child: Container(
                  constraints: const BoxConstraints(minHeight: 48),
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(LucideIcons.lineChart, color: AppColors.primary, size: 15),
                      SizedBox(width: 6),
                      Text(
                        'Калькулятор',
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          color: AppColors.primary,
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildPeriodSwitcher(bool isDark) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: _periods.map((period) {
          final isSelected = _selectedPeriod == period;
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(
                period,
                style: TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: isSelected
                      ? Colors.white
                      : (isDark ? AppColors.darkTextSecondary : AppColors.secondary),
                ),
              ),
              selected: isSelected,
              selectedColor: AppColors.primary,
              backgroundColor: isDark ? const Color(0xFF26282B) : const Color(0xFFE9ECF0),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppSpacing.radiusPill),
              ),
              side: BorderSide.none,
              onSelected: (val) {
                if (val) {
                  HapticFeedback.selectionClick();
                  if (_selectedPeriod == period) return;
                  ref.read(gradesProvider.notifier).loadGrades(period: period);
                }
              },
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildSearchBar(bool isDark, Color textPrimary, Color textSecondary) {
    return Container(
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF222427) : const Color(0xFFF1F3F6),
        borderRadius: BorderRadius.circular(16),
      ),
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: Row(
        children: [
          Icon(LucideIcons.search, size: 16, color: textSecondary),
          const SizedBox(width: 8),
          Expanded(
            child: TextField(
              controller: _searchController,
              onChanged: (val) {
                setState(() {
                  _searchQuery = val;
                });
              },
              style: TextStyle(
                fontFamily: 'Manrope',
                fontSize: 13,
                color: textPrimary,
              ),
              decoration: InputDecoration(
                hintText: 'Поиск по предмету...',
                hintStyle: TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 13,
                  color: textSecondary,
                ),
                border: InputBorder.none,
                isDense: true,
                constraints: const BoxConstraints(minHeight: 48),
                contentPadding: const EdgeInsets.symmetric(vertical: 15),
              ),
            ),
          ),
          if (_searchQuery.isNotEmpty)
            IconButton(
              tooltip: MaterialLocalizations.of(context).clearButtonTooltip,
              onPressed: () {
                _searchController.clear();
                setState(() {
                  _searchQuery = '';
                });
              },
              icon: Icon(LucideIcons.x, size: 16, color: textSecondary),
            ),
        ],
      ),
    );
  }

  Widget _buildSubjectCard(
    SubjectGradeSummary summary,
    bool isDark,
    Color textPrimary,
    Color textSecondary,
    Color cardBg,
  ) {
    final avg = summary.averageScore;
    final mark = summary.periodMark ?? 0;
    final markColor = _getGradeColor(mark > 0 ? mark : (avg >= 4.5 ? 5 : (avg >= 3.5 ? 4 : 3)));

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: cardBg,
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        border: Border.all(
          color: isDark ? Colors.white.withOpacity(0.06) : Colors.black.withOpacity(0.05),
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(isDark ? 0.2 : 0.03),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Text(
                  summary.subjectName,
                  style: TextStyle(
                    fontFamily: 'Manrope',
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: textPrimary,
                    letterSpacing: -0.3,
                  ),
                ),
              ),
              Row(
                children: [
                  // Average score pill
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: isDark ? const Color(0xFF2E3136) : const Color(0xFFE9ECF0),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      'ср. ${avg.toStringAsFixed(2)}',
                      style: TextStyle(
                        fontFamily: 'Manrope',
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: textPrimary,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  // Period Mark
                  Container(
                    width: 32,
                    height: 32,
                    decoration: BoxDecoration(
                      color: markColor,
                      shape: BoxShape.circle,
                      boxShadow: [
                        BoxShadow(
                          color: markColor.withOpacity(0.35),
                          blurRadius: 8,
                          offset: const Offset(0, 3),
                        ),
                      ],
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      mark > 0 ? mark.toString() : '—',
                      style: const TextStyle(
                        fontFamily: 'Manrope',
                        fontSize: 15,
                        fontWeight: FontWeight.w900,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
          const SizedBox(height: 12),

          // Grade Chips with Weight Superscript
          if (summary.grades.isEmpty)
            Text(
              'Нет текущих оценок',
              style: TextStyle(fontFamily: 'Manrope', fontSize: 12, color: textSecondary),
            )
          else
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: summary.grades.map((grade) {
                final color = _getGradeColor(grade.value);
                final weightStr = _formatWeightSuperscript(grade.weight);

                return Tooltip(
                  message: '${grade.topic ?? "Оценка"} (${grade.date.split("T")[0]})',
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: color.withOpacity(0.12),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: color.withOpacity(0.3)),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          grade.value.toString(),
                          style: TextStyle(
                            fontFamily: 'Manrope',
                            fontSize: 13,
                            fontWeight: FontWeight.w900,
                            color: color,
                          ),
                        ),
                        if (weightStr.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(left: 1),
                            child: Text(
                              weightStr,
                              style: TextStyle(
                                fontFamily: 'Manrope',
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: color.withOpacity(0.85),
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                );
              }).toList(),
            ),

          const SizedBox(height: 12),
          // Quick Simulate button
          Align(
            alignment: Alignment.centerRight,
            child: InkWell(
              onTap: () => _openGpaSimulator(summary),
              borderRadius: BorderRadius.circular(8),
              child: Container(
                constraints: const BoxConstraints(minHeight: 48),
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(LucideIcons.slidersHorizontal, size: 13, color: isDark ? const Color(0xFFFFA396) : AppColors.primary),
                    const SizedBox(width: 4),
                    Flexible(
                      child: Text(
                        AppLocalizations.of(context).translate('gradeCalculator'),
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: isDark ? const Color(0xFFFFA396) : AppColors.primary,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
