/// Teacher Ratings Screen
/// Displays teacher ratings and allows students to rate teachers

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../providers/rating_provider.dart';
import '../providers/auth_provider.dart';
import '../providers/user_provider.dart';
import '../services/api/user_service.dart';
import '../config/app_colors.dart';
import '../config/app_localizations.dart';

class TeacherRatingsScreen extends ConsumerStatefulWidget {
  const TeacherRatingsScreen({Key? key, this.teacherId}) : super(key: key);

  /// Учитель, выбранный заранее: экран открыли из его урока.
  final String? teacherId;

  @override
  ConsumerState<TeacherRatingsScreen> createState() =>
      _TeacherRatingsScreenState();
}

class _TeacherRatingsScreenState extends ConsumerState<TeacherRatingsScreen> {
  late String? _selectedTeacherId = widget.teacherId;
  final TextEditingController _commentController = TextEditingController();
  int _currentRating = 5;
  bool _isSubmitting = false;

  @override
  void dispose() {
    _commentController.dispose();
    super.dispose();
  }

  /// Список отзывов сервер отдаёт только администрации, остальным — 403.
  bool _canViewReviews(String? role) => role == 'ADMIN' || role == 'SUPERADMIN';

  void _loadTeacherRatings(String teacherId) {
    if (!_canViewReviews(ref.read(authProvider).role)) return;
    ref.read(ratingProvider.notifier).fetchTeacherRatings(teacherId);
  }

  String _text(String key) => AppLocalizations.of(context).translate(key);

  void _showMessage(String key) => ScaffoldMessenger.of(context)
      .showSnackBar(SnackBar(content: Text(_text(key))));

  Future<void> _submitRating() async {
    if (_selectedTeacherId == null) {
      _showMessage('trPickTeacher');
      return;
    }

    if (_commentController.text.trim().isEmpty) {
      _showMessage('trNeedComment');
      return;
    }

    setState(() {
      _isSubmitting = true;
    });

    try {
      HapticFeedback.mediumImpact();
      await ref.read(ratingProvider.notifier).rateTeacher(
            _selectedTeacherId!,
            _currentRating.toDouble(),
            _commentController.text.trim(),
          );

      if (mounted) {
        _showMessage('trSent');
        _commentController.clear();
        setState(() {
          _currentRating = 5;
        });
        _loadTeacherRatings(_selectedTeacherId!);
      }
    } catch (e) {
      if (mounted) {
        _showMessage('trSaveFailed');
      }
    } finally {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final scaffoldBg =
        isDark ? AppColors.darkBackgroundPrimary : AppColors.backgroundPrimary;
    final textPrimary =
        isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
    final textSecondary =
        isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final surfaceColor = isDark
        ? AppColors.darkBackgroundSecondary
        : AppColors.backgroundSecondary;
    final primaryColor =
        isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed;
    final borderColor =
        isDark ? AppColors.darkBorderSecondary : const Color(0xFFE8E8EA);

    final authState = ref.watch(authProvider);
    final userRole = authState.role;

    // Загрузить список учителей из API
    final teachersAsync = ref.watch(teachersProvider);

    return teachersAsync.when(
      loading: () => Scaffold(
        backgroundColor: scaffoldBg,
        appBar: AppBar(
          backgroundColor:
              isDark ? AppColors.darkSurfaceContainerLow : Colors.white,
          elevation: 0,
          title: Text(
            _text('trTitle'),
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.bold,
              color: textPrimary,
            ),
          ),
          leading: IconButton(
            tooltip: MaterialLocalizations.of(context).backButtonTooltip,
            icon: Icon(LucideIcons.arrowLeft, color: textPrimary),
            onPressed: () => Navigator.of(context).pop(),
          ),
        ),
        body: const Center(child: CircularProgressIndicator()),
      ),
      error: (error, stack) => Scaffold(
        backgroundColor: scaffoldBg,
        appBar: AppBar(
          backgroundColor:
              isDark ? AppColors.darkSurfaceContainerLow : Colors.white,
          elevation: 0,
          title: Text(
            _text('trTitle'),
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.bold,
              color: textPrimary,
            ),
          ),
          leading: IconButton(
            tooltip: MaterialLocalizations.of(context).backButtonTooltip,
            icon: Icon(LucideIcons.arrowLeft, color: textPrimary),
            onPressed: () => Navigator.of(context).pop(),
          ),
        ),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(32.0),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(LucideIcons.alertCircle, size: 56, color: textSecondary),
                const SizedBox(height: 16),
                Text(
                  _text('trTeachersFailed'),
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: textPrimary,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  _text('trCheckConnection'),
                  textAlign: TextAlign.center,
                  style: TextStyle(color: textSecondary),
                ),
                const SizedBox(height: 16),
                ElevatedButton.icon(
                  onPressed: () => ref.refresh(teachersProvider),
                  icon: const Icon(LucideIcons.refreshCw, size: 16),
                  label: Text(_text('retry')),
                ),
              ],
            ),
          ),
        ),
      ),
      data: (teachers) => _buildScreen(
          context,
          teachers,
          isDark,
          scaffoldBg,
          textPrimary,
          textSecondary,
          surfaceColor,
          primaryColor,
          borderColor,
          userRole),
    );
  }

  Widget _buildScreen(
    BuildContext context,
    List<Teacher> teachers,
    bool isDark,
    Color scaffoldBg,
    Color textPrimary,
    Color textSecondary,
    Color surfaceColor,
    Color primaryColor,
    Color borderColor,
    String? userRole,
  ) {
    // Учителя из урока в списке может уже не быть
    if (!teachers.any((t) => t.id == _selectedTeacherId)) _selectedTeacherId = null;
    final ratingState = ref.watch(ratingProvider);
    final averageRating = ref.watch(averageRatingProvider);

    return Scaffold(
      backgroundColor: scaffoldBg,
      appBar: AppBar(
        backgroundColor:
            isDark ? AppColors.darkSurfaceContainerLow : Colors.white,
        elevation: 0,
        title: Text(
          _text('trTitle'),
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.bold,
            color: textPrimary,
          ),
        ),
        leading: IconButton(
          tooltip: MaterialLocalizations.of(context).backButtonTooltip,
          icon: Icon(LucideIcons.arrowLeft, color: textPrimary),
          onPressed: () => Navigator.of(context).pop(),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Teacher Selection
            Text(
              _text('trPickTeacher'),
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: textPrimary,
              ),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(
                color: surfaceColor,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: borderColor),
              ),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  isExpanded: true,
                  value: _selectedTeacherId,
                  hint: Text(
                    _text('trPickTeacherHint'),
                    style: TextStyle(color: textSecondary),
                  ),
                  dropdownColor: surfaceColor,
                  style: TextStyle(color: textPrimary, fontSize: 16),
                  items: teachers.map((teacher) {
                    return DropdownMenuItem<String>(
                      value: teacher.id,
                      child: Text(teacher.fullName),
                    );
                  }).toList(),
                  onChanged: (value) {
                    setState(() {
                      _selectedTeacherId = value;
                    });
                    if (value != null) {
                      _loadTeacherRatings(value);
                    }
                  },
                ),
              ),
            ),

            const SizedBox(height: 24),

            // Rating Form (only for students)
            if (_selectedTeacherId != null && userRole == 'STUDENT') ...[
              Text(
                _text('rateTeacher'),
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: textPrimary,
                ),
              ),
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: surfaceColor,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: borderColor),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(_text('trYourScore'),
                        style: TextStyle(
                            color: textPrimary, fontWeight: FontWeight.w500)),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: List.generate(5, (index) {
                        return IconButton(
                          tooltip: AppLocalizations.of(context).translate('starOf').replaceFirst('{n}', '${index + 1}'),
                          isSelected: _currentRating == index + 1,
                          icon: Icon(
                            LucideIcons.star,
                            color: index < _currentRating ? const Color(0xFFFFB300) : Colors.grey.shade400,
                            size: 28,
                          ),
                          onPressed: () {
                            HapticFeedback.selectionClick();
                            setState(() {
                              _currentRating = index + 1;
                            });
                          },
                        );
                      }),
                    ),
                    Center(
                      child: Text(
                        _text('trScoreOf5')
                            .replaceFirst('{n}', '$_currentRating'),
                        style: TextStyle(
                            color: textPrimary,
                            fontSize: 16,
                            fontWeight: FontWeight.w600),
                      ),
                    ),
                    Center(
                      child: Text(_text('trScale'),
                          style:
                              TextStyle(color: textSecondary, fontSize: 12)),
                    ),
                    const SizedBox(height: 16),
                    Text(_text('comment'),
                        style: TextStyle(
                            color: textPrimary, fontWeight: FontWeight.w500)),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _commentController,
                      maxLines: 4,
                      style: TextStyle(color: textPrimary),
                      decoration: InputDecoration(
                        hintText: AppLocalizations.of(context).translate('reviewHint'),
                        helperText: AppLocalizations.of(context).translate('reviewPrivacy'),
                        helperMaxLines: 3,
                        helperStyle: TextStyle(color: textSecondary),
                        hintStyle: TextStyle(color: textSecondary),
                        filled: true,
                        fillColor: isDark
                            ? AppColors.darkSurfaceContainerLow
                            : Colors.white,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: BorderSide(color: borderColor),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: BorderSide(color: borderColor),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(12),
                          borderSide: BorderSide(color: primaryColor, width: 2),
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(_text('trAverageAccess'),
                        style: TextStyle(color: textSecondary, fontSize: 12)),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: primaryColor,
                          foregroundColor: isDark ? AppColors.darkOnPrimary : Colors.white,
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                        ),
                        onPressed: _isSubmitting ? null : _submitRating,
                        child: _isSubmitting
                            ? const SizedBox(
                                height: 20,
                                width: 20,
                                child: CircularProgressIndicator(
                                    color: Colors.white, strokeWidth: 2))
                            : Text(_text('trSend'),
                                style: const TextStyle(
                                    fontSize: 16, fontWeight: FontWeight.bold)),
                      ),
                    )
                  ],
                ),
              ),
            ],

            // Rating List (only for admins)
            if (_selectedTeacherId != null && _canViewReviews(userRole))
              ..._buildReviews(ratingState, averageRating, surfaceColor,
                  textPrimary, textSecondary, borderColor, isDark),
          ],
        ),
      ),
    );
  }

  List<Widget> _buildReviews(
    RatingState state,
    double average,
    Color surfaceColor,
    Color textPrimary,
    Color textSecondary,
    Color borderColor,
    bool isDark,
  ) {
    if (state.isLoading) {
      return const [
        Center(
          child: Padding(
            padding: EdgeInsets.all(32),
            child: CircularProgressIndicator(),
          ),
        ),
      ];
    }
    if (state.error != null) {
      return [
        Center(
          child: Column(
            children: [
              Text(_text('trReviewsFailed'),
                  style: TextStyle(color: textSecondary)),
              TextButton(
                onPressed: () => _loadTeacherRatings(_selectedTeacherId!),
                child: Text(_text('retry')),
              ),
            ],
          ),
        ),
      ];
    }
    if (state.items.isEmpty) {
      return [
        Center(
          child: Padding(
            padding: const EdgeInsets.all(32),
            child: Column(
              children: [
                Icon(LucideIcons.messageSquare, size: 40, color: textSecondary),
                const SizedBox(height: 12),
                Text(_text('trNoReviews'),
                    style: TextStyle(fontSize: 16, color: textSecondary)),
              ],
            ),
          ),
        ),
      ];
    }
    return [
      _AverageCard(
        average: average,
        count: state.items.length,
        surfaceColor: surfaceColor,
        borderColor: borderColor,
        textPrimary: textPrimary,
        textSecondary: textSecondary,
      ),
      const SizedBox(height: 24),
      Text(
        _text('trReviews'),
        style: TextStyle(
          fontSize: 18,
          fontWeight: FontWeight.bold,
          color: textPrimary,
        ),
      ),
      const SizedBox(height: 12),
      for (final rating in state.items)
        _RatingCard(
          rating: rating,
          surfaceColor: surfaceColor,
          textPrimary: textPrimary,
          textSecondary: textSecondary,
          isDark: isDark,
        ),
    ];
  }
}

class _Stars extends StatelessWidget {
  const _Stars({required this.value, required this.size});

  final double value;
  final double size;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 0; i < 5; i++)
            Icon(
              LucideIcons.star,
              size: size,
              color: i < value.round()
                  ? const Color(0xFFFFB300)
                  : Colors.grey.shade400,
            ),
        ],
      );
}

class _AverageCard extends StatelessWidget {
  const _AverageCard({
    required this.average,
    required this.count,
    required this.surfaceColor,
    required this.borderColor,
    required this.textPrimary,
    required this.textSecondary,
  });

  final double average;
  final int count;
  final Color surfaceColor;
  final Color borderColor;
  final Color textPrimary;
  final Color textSecondary;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final language = Localizations.localeOf(context).languageCode;
    // «по 1, 21, 31 оценке», остальное — «оценкам»; в английском единственное только 1
    final one = language == 'en' ? count == 1 : count % 10 == 1 && count % 100 != 11;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: surfaceColor,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: borderColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(l10n.translate('trAverage'),
              style: TextStyle(color: textSecondary)),
          Wrap(
            spacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                NumberFormat('0.0', language).format(average),
                style: TextStyle(
                  fontSize: 32,
                  fontWeight: FontWeight.w800,
                  color: textPrimary,
                ),
              ),
              Text(l10n.translate('trOutOf5'),
                  style: TextStyle(fontSize: 16, color: textSecondary)),
            ],
          ),
          _Stars(value: average, size: 18),
          const SizedBox(height: 6),
          Text(
            l10n
                .translate(one ? 'trFromOne' : 'trFromMany')
                .replaceFirst('{n}', '$count'),
            style: TextStyle(fontWeight: FontWeight.w600, color: textPrimary),
          ),
          Text(l10n.translate('trHiddenExcluded'),
              style: TextStyle(fontSize: 12, color: textSecondary)),
        ],
      ),
    );
  }
}

class _RatingCard extends StatelessWidget {
  final dynamic rating;
  final Color surfaceColor;
  final Color textPrimary;
  final Color textSecondary;
  final bool isDark;

  const _RatingCard({
    required this.rating,
    required this.surfaceColor,
    required this.textPrimary,
    required this.textSecondary,
    required this.isDark,
  });

  @override
  Widget build(BuildContext context) {
    final createdAt = DateTime.parse(rating.createdAt);
    final formattedDate = DateFormat(
            'd MMMM yyyy', Localizations.localeOf(context).languageCode)
        .format(createdAt.toLocal());

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: surfaceColor,
        borderRadius: BorderRadius.circular(16),
        border: isDark ? Border.all(color: AppColors.darkBorderPrimary) : null,
        boxShadow: isDark
            ? null
            : [
                const BoxShadow(
                  color: Color(0x08000000),
                  blurRadius: 10,
                  offset: Offset(0, 2),
                ),
              ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              _Stars(value: rating.rate, size: 16),
              Text(
                AppLocalizations.of(context)
                    .translate('trScoreOf5')
                    .replaceFirst('{n}', '${rating.rate.round()}'),
                style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: textPrimary),
              ),
              Text(
                formattedDate,
                style: TextStyle(fontSize: 12, color: textSecondary),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            rating.comment,
            style: TextStyle(
              fontSize: 14,
              color: textPrimary,
              height: 1.5,
            ),
          ),
        ],
      ),
    );
  }
}
