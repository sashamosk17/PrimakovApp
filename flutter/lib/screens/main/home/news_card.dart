import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:primakov_app/config/app_colors.dart';
import 'package:primakov_app/config/app_localizations.dart';
import 'package:primakov_app/config/app_spacing.dart';
import 'package:primakov_app/models/api_models.dart';
import 'package:primakov_app/providers/announcement_provider.dart';
import 'package:primakov_app/screens/announcements_screen.dart';
import 'package:primakov_app/widgets/tap_target.dart';

/// Новости гимназии на главной: нажатие на левую или правую половину текста
/// и свайп листают новости, «Читать полностью» есть только у текста,
/// который не поместился в пять строк.
class NewsCard extends ConsumerStatefulWidget {
  const NewsCard({super.key});

  @override
  ConsumerState<NewsCard> createState() => _NewsCardState();
}

class _NewsCardState extends ConsumerState<NewsCard> {
  static const _collapsedLines = 5;
  static const _swipeVelocity = 120;

  /// Новость помним по id: после обновления ленты её номер мог измениться.
  String? _currentId;
  String? _expandedId;
  int _direction = 1;

  /// Листает на [step] новостей; за первой и последней ничего не происходит.
  void _turn(int step, int index, List<Announcement> items) {
    final target = index + step;
    if (target < 0 || target >= items.length) return;
    HapticFeedback.selectionClick();
    setState(() {
      _direction = step;
      _currentId = items[target].id;
      _expandedId = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(announcementProvider);
    final loc = AppLocalizations.of(context);
    final items = [for (final item in state.items) item.localized(loc.locale.languageCode)];
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final found = items.indexWhere((item) => item.id == _currentId);
    final index = found < 0 ? 0 : found;

    return Container(
      constraints: const BoxConstraints(minHeight: 140),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: isDark
            ? AppColors.darkBackgroundSecondary
            : AppColors.backgroundSecondary,
        borderRadius: BorderRadius.circular(AppSpacing.radiusCard),
        border: Border.all(
          color: isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder,
        ),
        boxShadow: isDark ? AppColors.darkCardShadow : AppColors.cardShadow,
      ),
      child: AnimatedSize(
        duration: const Duration(milliseconds: 320),
        curve: Curves.easeInOutCubic,
        alignment: Alignment.topCenter,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _header(loc, isDark, index, items),
            const SizedBox(height: 4),
            if (items.isEmpty)
              Padding(
                padding: const EdgeInsets.all(24),
                child: Text(
                  state.isLoading
                      ? loc.loading
                      : state.error != null
                          ? loc.error
                          : loc.translate('noNews'),
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: isDark
                        ? AppColors.darkTextSecondary
                        : AppColors.textSecondary,
                    fontSize: 14,
                  ),
                ),
              )
            else
              _pager(loc, isDark, index, items),
          ],
        ),
      ),
    );
  }

  Widget _header(AppLocalizations loc, bool isDark, int index,
      List<Announcement> items) {
    final total = items.length;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: Row(
        children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: isDark ? AppColors.darkLightGray : AppColors.lightGray,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(
              LucideIcons.megaphone,
              color: isDark ? AppColors.darkIconGray : AppColors.iconGray,
              size: 18,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              loc.schoolNews,
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
              ),
            ),
          ),
          if (total > 1) ...[
            _arrow(LucideIcons.chevronLeft, loc.translate('previousNews'),
                isDark, index > 0 ? () => _turn(-1, index, items) : null),
            Text(
              '${index + 1}/$total',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: isDark
                    ? AppColors.darkTextSecondary
                    : AppColors.textSecondary,
              ),
            ),
            _arrow(LucideIcons.chevronRight, loc.translate('nextNews'), isDark,
                index < total - 1 ? () => _turn(1, index, items) : null),
          ],
        ],
      ),
    );
  }

  Widget _arrow(
      IconData icon, String tooltip, bool isDark, VoidCallback? onPressed) {
    return IconButton(
      tooltip: tooltip,
      visualDensity: VisualDensity.compact,
      padding: EdgeInsets.zero,
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
      color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
      disabledColor: isDark
          ? AppColors.darkTextSecondary.withAlpha(80)
          : Colors.grey.shade400,
      icon: Icon(icon, size: 18),
      onPressed: onPressed,
    );
  }

  Widget _pager(AppLocalizations loc, bool isDark, int index,
      List<Announcement> items) {
    final news = items[index];
    final total = items.length;
    return LayoutBuilder(
      builder: (context, constraints) => GestureDetector(
        behavior: HitTestBehavior.opaque,
        // Диктору и клавиатуре листание доступно кнопками в шапке
        excludeFromSemantics: true,
        onTapUp: total < 2
            ? null
            : (details) => _turn(
                details.localPosition.dx < constraints.maxWidth / 2 ? -1 : 1,
                index,
                items),
        onHorizontalDragEnd: total < 2
            ? null
            : (details) {
                final velocity = details.primaryVelocity ?? 0;
                if (velocity.abs() < _swipeVelocity) return;
                _turn(velocity < 0 ? 1 : -1, index, items);
              },
        child: AnimatedSwitcher(
          duration: const Duration(milliseconds: 280),
          switchInCurve: Curves.easeOutCubic,
          switchOutCurve: Curves.easeInCubic,
          layoutBuilder: (current, previous) => Stack(
            alignment: Alignment.topCenter,
            children: [...previous, if (current != null) current],
          ),
          transitionBuilder: (child, animation) => SlideTransition(
            position: Tween<Offset>(
              begin: Offset(_direction * 0.2, 0),
              end: Offset.zero,
            ).animate(animation),
            child: FadeTransition(opacity: animation, child: child),
          ),
          child: KeyedSubtree(
            key: ValueKey(news.id),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
              child: _body(news, loc, isDark, constraints.maxWidth - 32),
            ),
          ),
        ),
      ),
    );
  }

  Widget _body(
      Announcement news, AppLocalizations loc, bool isDark, double width) {
    final content = news.content;
    final secondary =
        isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final contentStyle = DefaultTextStyle.of(context).style.merge(TextStyle(
          fontFamily: 'Manrope',
          fontSize: 13,
          color: secondary,
          height: 1.5,
        ));
    final isExpanded = _expandedId == news.id;
    final overflows = _overflows(content, contentStyle, width);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          news.title,
          style: TextStyle(
            fontFamily: 'Manrope',
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: isDark ? AppColors.darkTextPrimary : AppColors.textPrimary,
            height: 1.3,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          content,
          maxLines: isExpanded ? null : _collapsedLines,
          overflow: isExpanded ? null : TextOverflow.ellipsis,
          style: contentStyle,
        ),
        // Wrap: на узком экране с крупным шрифтом кнопки встают друг под друга
        SizedBox(
          width: double.infinity,
          child: Wrap(
            alignment:
                overflows ? WrapAlignment.spaceBetween : WrapAlignment.end,
            children: [
              if (overflows)
                _action(
                  isExpanded ? loc.collapse : loc.readMore,
                  isExpanded ? LucideIcons.chevronUp : LucideIcons.chevronDown,
                  isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed,
                  () {
                    HapticFeedback.lightImpact();
                    setState(() {
                      _currentId = news.id;
                      _expandedId = isExpanded ? null : news.id;
                    });
                  },
                ),
              _action(loc.openNews, LucideIcons.expand, secondary,
                  () => _openNews(context, news, content, isDark, loc)),
            ],
          ),
        ),
      ],
    );
  }

  Widget _action(
      String label, IconData icon, Color color, VoidCallback onTap) {
    return TapTarget(
      onTap: onTap,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            style: TextStyle(
              fontFamily: 'Manrope',
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
          const SizedBox(width: 4),
          Icon(icon, size: 13, color: color),
        ],
      ),
    );
  }

  /// Не помещается ли [text] в свёрнутую карточку при этой ширине и шрифте.
  bool _overflows(String text, TextStyle style, double width) {
    final bold = MediaQuery.boldTextOf(context);
    final painter = TextPainter(
      text: TextSpan(
          text: text,
          style: bold ? style.copyWith(fontWeight: FontWeight.bold) : style),
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
      locale: Localizations.maybeLocaleOf(context),
      maxLines: _collapsedLines,
      ellipsis: '…',
    )..layout(maxWidth: width);
    final result = painter.didExceedMaxLines;
    painter.dispose();
    return result;
  }
}

void _openNews(BuildContext context, Announcement news, String cleanDescription, bool isDark, AppLocalizations loc) {
  HapticFeedback.mediumImpact();
  final createdAt = DateTime.tryParse(news.createdAt) ?? DateTime.now();
  final formattedDate = DateFormat('d MMMM yyyy, HH:mm', 'ru').format(createdAt);
  final textPrimary = isDark ? AppColors.darkTextPrimary : AppColors.textPrimary;
  final textSecondary = isDark ? AppColors.darkTextSecondary : AppColors.textSecondary;
  final cardBg = isDark ? AppColors.darkBackgroundSecondary : Colors.white;

  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    barrierColor: Colors.black.withOpacity(0.55),
    builder: (ctx) {
      return Container(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(ctx).size.height * 0.85,
        ),
        decoration: BoxDecoration(
          color: cardBg,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.25),
              blurRadius: 24,
              offset: const Offset(0, -6),
            ),
          ],
        ),
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Top drag handle
              Center(
                child: Container(
                  margin: const EdgeInsets.only(top: 12, bottom: 8),
                  width: 44,
                  height: 5,
                  decoration: BoxDecoration(
                    color: isDark ? Colors.white24 : Colors.black12,
                    borderRadius: BorderRadius.circular(999),
                  ),
                ),
              ),

              // Header with category badge & close button
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: (isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed).withOpacity(0.12),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: (isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed).withOpacity(0.25),
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            LucideIcons.megaphone,
                            size: 14,
                            color: isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            loc.schoolNews,
                            style: TextStyle(
                              fontFamily: 'Manrope',
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              letterSpacing: 0.5,
                              color: isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      tooltip: MaterialLocalizations.of(context).closeButtonTooltip,
                      onPressed: () {
                        HapticFeedback.lightImpact();
                        Navigator.of(ctx).pop();
                      },
                      icon: Container(
                        padding: const EdgeInsets.all(5),
                        decoration: BoxDecoration(
                          color: isDark ? Colors.white10 : Colors.black.withOpacity(0.05),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(
                          LucideIcons.x,
                          size: 18,
                          color: textSecondary,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              // Scrollable Content
              Flexible(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        news.title,
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontSize: 21,
                          fontWeight: FontWeight.w800,
                          color: textPrimary,
                          height: 1.25,
                          letterSpacing: -0.3,
                        ),
                      ),
                      const SizedBox(height: 10),
                      Wrap(
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 12,
                        runSpacing: 4,
                        children: [
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(LucideIcons.calendar, size: 13, color: textSecondary),
                              const SizedBox(width: 5),
                              Text(
                                formattedDate,
                                style: TextStyle(
                                  fontFamily: 'Manrope',
                                  fontSize: 12,
                                  fontWeight: FontWeight.w500,
                                  color: textSecondary,
                                ),
                              ),
                            ],
                          ),
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(LucideIcons.landmark, size: 13, color: textSecondary),
                              const SizedBox(width: 5),
                              Text(
                                'Гимназия Примакова',
                                style: TextStyle(
                                  fontFamily: 'Manrope',
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      Container(
                        height: 1,
                        color: isDark ? AppColors.darkBorderPrimary : const Color(0xFFEEEEEE),
                      ),
                      const SizedBox(height: 16),
                      SelectableText(
                        cleanDescription,
                        style: TextStyle(
                          fontFamily: 'Manrope',
                          fontSize: 15,
                          height: 1.6,
                          color: textPrimary,
                        ),
                      ),
                      const SizedBox(height: 24),
                      // Quick Action Button: "Все новости гимназии"
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(vertical: 13),
                                side: BorderSide(
                                  color: (isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed).withOpacity(0.35),
                                  width: 1.2,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                              icon: Icon(
                                LucideIcons.newspaper,
                                size: 16,
                                color: isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed,
                              ),
                              label: Text(
                                loc.translate('allAnnouncements') != 'allAnnouncements'
                                    ? loc.translate('allAnnouncements')
                                    : 'Все новости гимназии',
                                style: TextStyle(
                                  fontFamily: 'Manrope',
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  color: isDark ? AppColors.darkPrimaryRed : AppColors.primaryRed,
                                ),
                              ),
                              onPressed: () {
                                Navigator.of(ctx).pop();
                                Navigator.of(context).push(
                                  MaterialPageRoute(builder: (c) => const AnnouncementsScreen()),
                                );
                              },
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 24),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    },
  );
}
