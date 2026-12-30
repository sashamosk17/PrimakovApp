import '../../config/app_colors.dart';
import '../../config/app_localizations.dart';
import '../../config/app_spacing.dart';
/// Redesigned based on stitch/_2 design

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:confetti/confetti.dart';
import '../../providers/deadline_provider.dart';
import '../../providers/auth_provider.dart';
import '../../models/api_models.dart';
import '../../widgets/notification_bell_icon.dart';
import 'notification_center_screen.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'add_deadline_screen.dart';
import '../../widgets/tap_target.dart';

class DeadlineScreen extends ConsumerStatefulWidget {
  const DeadlineScreen({Key? key}) : super(key: key);

  @override
  ConsumerState<DeadlineScreen> createState() => _DeadlineScreenState();
}

class _DeadlineScreenState extends ConsumerState<DeadlineScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  late ConfettiController _confettiController;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _confettiController = ConfettiController(duration: const Duration(milliseconds: 800));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _loadDeadlines();
    });
  }

  @override
  void dispose() {
    _tabController.dispose();
    _confettiController.dispose();
    super.dispose();
  }

  Future<void> _loadDeadlines() async {
    final userId = ref.read(userIdProvider) ?? 'user-1';
    await ref.read(deadlineProvider.notifier).fetchDeadlines(userId);
  }

  /// false — отметка не сохранилась.
  Future<bool> _toggleDeadline(String deadlineId) async {
    final deadline = ref.read(allDeadlinesProvider).firstWhere((d) => d.id == deadlineId);
    final wasCompleted = deadline.status == DeadlineStatus.COMPLETED;

    if (!wasCompleted) {
      HapticFeedback.mediumImpact();
    } else {
      HapticFeedback.lightImpact();
    }

    try {
      await ref.read(deadlineProvider.notifier).completeDeadline(deadlineId);
    } on Exception {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(AppLocalizations.of(context).translate('dlMarkFailed'))),
        );
      }
      return false;
    }

    // Запускаем конфетти только один раз при завершении (не при отмене)
    if (!wasCompleted && mounted) {
      _confettiController.play();
    }
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final pendingDeadlines = ref.watch(pendingDeadlinesProvider);
    final completedDeadlines = ref.watch(completedDeadlinesProvider);
    final isLoading = ref.watch(deadlineLoadingProvider);
    final hasError = ref.watch(deadlineErrorProvider) != null;
    final hasItems = pendingDeadlines.isNotEmpty || completedDeadlines.isNotEmpty;

    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final scaffoldBg = isDark ? AppColors.darkBackgroundPrimary : AppColors.backgroundPrimary;
    final appBarBg = isDark ? AppColors.darkSurfaceContainerLow.withAlpha((0.9 * 255).round()) : const Color(0xCCF3F3F5);
    final primaryColor = isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed;
    final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
    final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final iconBg = isDark ? AppColors.darkMediumGray : AppColors.mediumGray;

    return Scaffold(
      backgroundColor: scaffoldBg,
      body: Stack(
        children: [
          NestedScrollView(
            headerSliverBuilder: (context, innerBoxIsScrolled) => [
              // Top App Bar
              SliverAppBar(
                floating: true,
                pinned: true,
                backgroundColor: appBarBg,
                elevation: 0,
                title: Row(
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: iconBg,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Icon(
                        LucideIcons.graduationCap,
                        color: primaryColor,
                        size: 22,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Text(
                      'Дедлайны',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: textPrimary,
                        letterSpacing: 0.5,
                      ),
                    ),
                  ],
                ),
                actions: [
                  NotificationBellIcon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationCenterScreen()))),
                ],
                bottom: PreferredSize(
                  preferredSize: const Size.fromHeight(50),
                  child: Container(
                    color: appBarBg,
                    child: TabBar(
                      controller: _tabController,
                      onTap: (_) => HapticFeedback.selectionClick(),
                      indicatorColor: primaryColor,
                      indicatorWeight: 3,
                      labelColor: primaryColor,
                      unselectedLabelColor: textSecondary,
                      labelStyle: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        letterSpacing: 0.5,
                      ),
                      tabs: const [
                        Tab(text: 'Предстоящие'),
                        Tab(text: 'Выполненные'),
                      ],
                    ),
                  ),
                ),
              ),
            ],
            body: isLoading
                ? const Center(child: CircularProgressIndicator())
                : hasError && !hasItems
                ? Center(child: SingleChildScrollView(child: _LoadError(onRetry: _loadDeadlines)))
                : Column(children: [
                  if (hasError) _LoadError(onRetry: _loadDeadlines),
                  Expanded(child: TabBarView(
                    controller: _tabController,
                    children: [
                      // Предстоящие дедлайны
                      _PendingDeadlinesTab(
                        deadlines: pendingDeadlines,
                        onToggle: _toggleDeadline,
                        onRefresh: _loadDeadlines,
                      ),
                      // Выполненные дедлайны
                      _CompletedDeadlinesTab(
                        deadlines: completedDeadlines,
                        onToggle: _toggleDeadline,
                        onRefresh: _loadDeadlines,
                      ),
                    ],
                  )),
                ]),
          ),

          // Confetti overlay
          Align(
            alignment: Alignment.topCenter,
            child: ConfettiWidget(
              confettiController: _confettiController,
              blastDirection: 3.14 / 2, // down
              emissionFrequency: 0.1,
              numberOfParticles: 15,
              maxBlastForce: 20,
              minBlastForce: 10,
              gravity: 0.5,
              shouldLoop: false,
              colors: [
                AppColors.primaryRed,
                AppColors.primaryRedLight,
                Colors.red.shade200,
                Colors.red.shade100,
              ],
            ),
          ),
        ],
      ),

      // FAB
      floatingActionButton: Container(
        width: 56,
        height: 56,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [AppColors.primaryRed, AppColors.primaryRedLight],
          ),
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: () {
              showAddDeadlineModal(context);
            },
            child: Icon(
              LucideIcons.plus,
              color: AppColors.backgroundSecondary,
              size: 28,
              semanticLabel: AppLocalizations.of(context).translate('addDeadline'),
            ),
          ),
        ),
      ),
    );
  }
}

/// Сбой загрузки: без него пустой список выглядел бы как «дедлайнов нет» (FL-67).
class _LoadError extends StatelessWidget {
  const _LoadError({required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 16, 24, 0),
      child: Column(
        children: [
          Text(
            loc.loadFailed,
            textAlign: TextAlign.center,
            style: TextStyle(color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary),
          ),
          TextButton(onPressed: onRetry, child: Text(loc.retry)),
        ],
      ),
    );
  }
}

// Pending Deadlines Tab
class _PendingDeadlinesTab extends StatelessWidget {
  final List<Deadline> deadlines;
  final Future<bool> Function(String) onToggle;
  final Future<void> Function() onRefresh;

  const _PendingDeadlinesTab({
    required this.deadlines,
    required this.onToggle,
    required this.onRefresh,
  });

  @override
  Widget build(BuildContext context) {
    // Группировка дедлайнов по неделям
    final thisWeek = <Deadline>[];
    final nextWeek = <Deadline>[];
    final undated = <Deadline>[];
    final now = DateTime.now();
    final nextMonday = DateTime(now.year, now.month, now.day + 8 - now.weekday);

    for (final deadline in deadlines) {
      final dueDate = deadline.dueAt;
      if (dueDate == null) {
        undated.add(deadline);
      } else if (dueDate.isBefore(nextMonday)) {
        thisWeek.add(deadline);
      } else {
        nextWeek.add(deadline);
      }
    }

    if (deadlines.isEmpty) {
      return RefreshIndicator(
        onRefresh: onRefresh,
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(48),
                  child: Builder(
                    builder: (context) {
                      final isDark = Theme.of(context).brightness == Brightness.dark;
                      return Text(
                        'Нет активных дедлайнов',
                        style: TextStyle(
                          fontSize: 16,
                          color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                        ),
                      );
                    },
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        primary: false,
        padding: const EdgeInsets.fromLTRB(24, 16, 24, 100),
        children: [
        // Текущая неделя
        if (thisWeek.isNotEmpty) ...[
          const _SectionHeader(
            label: 'ПРЕДСТОЯЩИЕ',
            title: 'Текущая неделя',
          ),
          const SizedBox(height: 24),
          ...thisWeek.map((deadline) => _AnimatedDeadlineCard(
                key: ValueKey(deadline.id),
                deadline: deadline,
                onToggle: () => onToggle(deadline.id),
              )),
        ],

        // Совет дня
        const SizedBox(height: 24),
        const _TipCard(),
        const SizedBox(height: 32),

        // Следующая неделя
        if (nextWeek.isNotEmpty) ...[
          const _SectionHeader(
            label: 'СЛЕДУЮЩАЯ НЕДЕЛЯ',
            title: 'Позже',
          ),
          const SizedBox(height: 24),
          ...nextWeek.map((deadline) => _AnimatedDeadlineCard(
                key: ValueKey(deadline.id),
                deadline: deadline,
                onToggle: () => onToggle(deadline.id),
              )),
        ],

        if (undated.isNotEmpty) ...[
          if (nextWeek.isNotEmpty) const SizedBox(height: 16),
          _SectionHeader(title: AppLocalizations.of(context).translate('dlNoDate')),
          const SizedBox(height: 24),
          ...undated.map((deadline) => _AnimatedDeadlineCard(
                key: ValueKey(deadline.id),
                deadline: deadline,
                onToggle: () => onToggle(deadline.id),
              )),
        ],
      ],
    ),
  );
  }
}

// Animated wrapper for deadline card
class _AnimatedDeadlineCard extends StatefulWidget {
  final Deadline deadline;
  final Future<bool> Function() onToggle;

  const _AnimatedDeadlineCard({
    Key? key,
    required this.deadline,
    required this.onToggle,
  }) : super(key: key);

  @override
  State<_AnimatedDeadlineCard> createState() => _AnimatedDeadlineCardState();
}

class _AnimatedDeadlineCardState extends State<_AnimatedDeadlineCard> with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation<double> _fadeAnimation;
  late Animation<double> _scaleAnimation;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      duration: const Duration(milliseconds: 300),
      vsync: this,
    );

    _fadeAnimation = Tween<double>(begin: 1.0, end: 0.0).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeOut),
    );

    _scaleAnimation = Tween<double>(begin: 1.0, end: 0.8).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeOut),
    );
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  bool _busy = false;

  Future<void> _handleToggle() async {
    if (_busy) return;
    _busy = true;
    await _controller.forward();
    // Удачная отметка убирает карточку из списка, при сбое её нужно вернуть
    if (!await widget.onToggle() && mounted) await _controller.reverse();
    _busy = false;
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: _fadeAnimation,
      child: ScaleTransition(
        scale: _scaleAnimation,
        child: _DeadlineCard(
          deadline: widget.deadline,
          onToggle: _handleToggle,
        ),
      ),
    );
  }
}

// Completed Deadlines Tab
class _CompletedDeadlinesTab extends StatelessWidget {
  final List<Deadline> deadlines;
  final Future<bool> Function(String) onToggle;
  final Future<void> Function() onRefresh;

  const _CompletedDeadlinesTab({
    required this.deadlines,
    required this.onToggle,
    required this.onRefresh,
  });

  @override
  Widget build(BuildContext context) {
    if (deadlines.isEmpty) {
      return RefreshIndicator(
        onRefresh: onRefresh,
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(48),
                  child: Builder(
                    builder: (context) {
                      final isDark = Theme.of(context).brightness == Brightness.dark;
                      return Text(
                        'Нет выполненных дедлайнов',
                        style: TextStyle(
                          fontSize: 16,
                          color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
                        ),
                      );
                    },
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        primary: false,
        padding: const EdgeInsets.fromLTRB(24, 16, 24, 100),
        children: [
          const _SectionHeader(
            label: 'ВЫПОЛНЕНО',
            title: 'Завершенные задачи',
          ),
          const SizedBox(height: 24),
          ...deadlines.map((deadline) => _DeadlineCard(
                deadline: deadline,
                onToggle: () => onToggle(deadline.id),
              )),
        ],
      ),
    );
  }
}

// Section Header Widget
class _SectionHeader extends StatelessWidget {
  final String? label;
  final String title;

  const _SectionHeader({
    this.label,
    required this.title,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (label case final label?) ...[
          Text(
            label,
            style: TextStyle(
              color: isDark ? AppColors.darkTextSecondary : AppColors.textSecondary,
              letterSpacing: 2,
            ),
          ),
          const SizedBox(height: 4),
        ],
        Text(
          title,
          style: TextStyle(
            fontSize: 28,
            fontWeight: FontWeight.w800,
            color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
            letterSpacing: -0.5,
          ),
        ),
      ],
    );
  }
}

// Deadline Card Widget
class _DeadlineCard extends StatelessWidget {
  final Deadline deadline;
  final VoidCallback onToggle;

  const _DeadlineCard({
    required this.deadline,
    required this.onToggle,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final dueDate = deadline.dueAt;
    final dateFormat = DateFormat('d MMM', 'ru');
    final timeFormat = DateFormat('HH:mm');
    final isCompleted = deadline.status == DeadlineStatus.COMPLETED;
    final cardColor = isDark ? AppColors.darkBackgroundSecondary : AppColors.backgroundSecondary;
    final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
    final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final primaryColor = isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed;
    final borderColor = isDark ? AppColors.darkBorderPrimary : AppColors.borderPrimary;
    final subjectBg = isDark ? AppColors.darkSurfaceContainerHigh : const Color(0xFFE8E8EA);
    final dateBg = isDark ? AppColors.darkStoryBackground : Colors.red.shade100;
    final descColor = isDark
        ? AppColors.darkTextPrimary.withAlpha((0.8 * 255).round())
        : const Color(0xCC1A1C1D);
    final timeColor = isDark
        ? AppColors.darkTextSecondary.withAlpha((0.8 * 255).round())
        : const Color(0xCC5F5E5E);

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: cardColor,
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        border: Border.all(
          color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder,
          width: 1,
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Checkbox
          Padding(
            padding: EdgeInsets.zero,
            child: TapTarget(
              label: '${AppLocalizations.of(context).translate('markDone')}: ${deadline.title}',
              checked: isCompleted,
              radius: 24,
              onTap: onToggle,
              child: Container(
                width: 28,
                height: 28,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: isCompleted ? primaryColor : borderColor,
                    width: 2,
                  ),
                  color: isCompleted ? primaryColor : Colors.transparent,
                ),
                child: isCompleted
                    ? Icon(
                        LucideIcons.check,
                        size: 14,
                        color: isDark ? AppColors.darkOnPrimary : AppColors.backgroundSecondary,
                      )
                    : null,
              ),
            ),
          ),
          const SizedBox(width: 8),

          // Content
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            deadline.title,
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.bold,
                              color: textPrimary,
                              height: 1.3,
                            ),
                          ),
                          if (deadline.description.isNotEmpty) ...[
                            const SizedBox(height: 8),
                            Text(
                              deadline.description,
                              style: TextStyle(
                                fontSize: 14,
                                color: descColor,
                                height: 1.5,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    if (dueDate != null) const SizedBox(width: 12),
                    // Date Badge
                    if (dueDate != null) Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: dateBg,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        dateFormat.format(dueDate),
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.bold,
                          color: primaryColor,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),

                // Meta info
                Row(
                  children: [
                    if (deadline.subject case final subject? when subject.isNotEmpty) ...[
                      Flexible(child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: subjectBg,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          subject.toUpperCase(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: textSecondary, letterSpacing: 1.2),
                        ),
                      )),
                      const SizedBox(width: 8),
                      Container(
                        width: 4,
                        height: 4,
                        decoration: BoxDecoration(
                          color: isDark ? AppColors.darkBorderPrimary : AppColors.borderPrimary,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 8),
                    ],
                    Icon(
                      LucideIcons.clock,
                      size: 13,
                      color: timeColor,
                    ),
                    const SizedBox(width: 4),
                    Text(
                      dueDate == null ? AppLocalizations.of(context).translate('dlNoDate') : timeFormat.format(dueDate),
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w500,
                        color: timeColor,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// Tip Card Widget - Enhanced design from stitch/_2
class _TipCard extends StatelessWidget {
  const _TipCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            AppColors.primaryRedLight,
            AppColors.primaryRed,
          ],
        ),
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
      ),
      child: Stack(
        children: [
          // Decorative pattern overlay
          Positioned.fill(
            child: Opacity(
              opacity: 0.1,
              child: CustomPaint(
                painter: _PatternPainter(),
              ),
            ),
          ),

          // Content
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: const Color(0x33FFFFFF),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Icon(
                      LucideIcons.lightbulb,
                      color: Colors.red.shade200,
                      size: 18,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Text(
                    'Совет дня',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                      color: Colors.red.shade200,
                      fontFamily: 'Manrope',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              const Text(
                'Разбивайте сложные задачи на этапы по 25 минут для лучшей концентрации.',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: Color(0xE6FFFFFF),
                  height: 1.5,
                  fontFamily: 'Inter',
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// Custom painter for decorative pattern
class _PatternPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = Colors.white
      ..strokeWidth = 1.5
      ..style = PaintingStyle.stroke;

    // Draw diagonal lines pattern
    for (double i = -size.height; i < size.width; i += 20) {
      canvas.drawLine(
        Offset(i, 0),
        Offset(i + size.height, size.height),
        paint,
      );
    }

    // Draw dots pattern
    for (double x = 10; x < size.width; x += 30) {
      for (double y = 10; y < size.height; y += 30) {
        canvas.drawCircle(Offset(x, y), 2, paint..style = PaintingStyle.fill);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}



