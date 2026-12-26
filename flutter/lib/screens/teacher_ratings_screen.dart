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
  double _currentRating = 5.0;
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

  Future<void> _submitRating() async {
    if (_selectedTeacherId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Выберите учителя')),
      );
      return;
    }

    if (_commentController.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Напишите комментарий')),
      );
      return;
    }

    setState(() {
      _isSubmitting = true;
    });

    try {
      HapticFeedback.mediumImpact();
      await ref.read(ratingProvider.notifier).rateTeacher(
            _selectedTeacherId!,
            _currentRating,
            _commentController.text.trim(),
          );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Оценка успешно отправлена')),
        );
        _commentController.clear();
        setState(() {
          _currentRating = 5.0;
        });
        _loadTeacherRatings(_selectedTeacherId!);
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(Localizations.localeOf(context).languageCode == 'en' ? 'Could not save changes' : 'Не удалось сохранить изменения')),
        );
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
            'Рейтинги учителей',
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
            'Рейтинги учителей',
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
                  'Ошибка загрузки учителей',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: textPrimary,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Не удалось загрузить список преподавателей. Пожалуйста, проверьте подключение и повторите попытку.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: textSecondary),
                ),
                const SizedBox(height: 16),
                ElevatedButton.icon(
                  onPressed: () => ref.refresh(teachersProvider),
                  icon: const Icon(LucideIcons.refreshCw, size: 16),
                  label: const Text('Повторить попытку'),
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
    final ratings = ratingState.items;
    final isLoading = ratingState.isLoading;
    final averageRating = ref.watch(averageRatingProvider);

    return Scaffold(
      backgroundColor: scaffoldBg,
      appBar: AppBar(
        backgroundColor:
            isDark ? AppColors.darkSurfaceContainerLow : Colors.white,
        elevation: 0,
        title: Text(
          'Рейтинги учителей',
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
              'Выберите учителя',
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
                    'Выберите учителя...',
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
                'Оценить учителя',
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
                    Text('Оценка:',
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
                              _currentRating = index + 1.0;
                            });
                          },
                        );
                      }),
                    ),
                    const SizedBox(height: 16),
                    Text('Комментарий:',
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
                            : const Text('Отправить оценку',
                                style: TextStyle(
                                    fontSize: 16, fontWeight: FontWeight.bold)),
                      ),
                    )
                  ],
                ),
              ),
            ],

            // Rating List (only for admins)
            if (_selectedTeacherId != null && _canViewReviews(userRole)) ...[
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Отзывы',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.bold,
                      color: textPrimary,
                    ),
                  ),
                  if (ratings.isNotEmpty)
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFB300).withOpacity(0.1),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            LucideIcons.star,
                            color: Color(0xFFFFB300),
                            size: 16,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            averageRating.toStringAsFixed(1),
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFFFFB300),
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              if (isLoading)
                const Center(
                  child: Padding(
                    padding: EdgeInsets.all(32.0),
                    child: CircularProgressIndicator(),
                  ),
                )
              else if (ratings.isEmpty)
                Center(
                  child: Padding(
                    padding: const EdgeInsets.all(32.0),
                    child: Column(
                      children: [
                        Icon(
                          LucideIcons.messageSquare,
                          size: 40,
                          color: textSecondary,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          'Пока нет отзывов',
                          style: TextStyle(
                            fontSize: 16,
                            color: textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                )
              else
                ...ratings.map((rating) => _RatingCard(
                      rating: rating,
                      surfaceColor: surfaceColor,
                      textPrimary: textPrimary,
                      textSecondary: textSecondary,
                      isDark: isDark,
                    )),
            ],
          ],
        ),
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
    final formattedDate = DateFormat('d MMMM yyyy', 'ru').format(createdAt);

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
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: List.generate(5, (index) {
                  return Icon(
                    index < rating.rate.floor()
                        ? LucideIcons.star
                        : LucideIcons.star,
                    color: index < rating.rate.floor() ? const Color(0xFFFFB300) : Colors.grey.shade400,
                    size: 16,
                  );
                }),
              ),
              Text(
                formattedDate,
                style: TextStyle(
                  fontSize: 12,
                  color: textSecondary,
                ),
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
