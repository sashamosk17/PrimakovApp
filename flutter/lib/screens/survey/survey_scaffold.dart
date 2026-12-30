import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../config/app_colors.dart';
import '../../config/app_localizations.dart';
import '../../config/ui_error.dart';
import '../../widgets/centered_sliver.dart';

/// Цвета экранов СОП для светлой и тёмной темы.
class SurveyColors {
  SurveyColors.of(BuildContext context) : _dark = Theme.of(context).brightness == Brightness.dark;
  final bool _dark;

  Color get background => _dark ? AppColors.darkBackgroundPrimary : AppColors.backgroundPrimary;
  Color get text => _dark ? AppColors.darkTextPrimary : AppColors.textPrimary;
  Color get secondary => _dark ? AppColors.darkTextSecondary : AppColors.textSecondary;
  Color get primary => _dark ? AppColors.darkPrimary : AppColors.primary;
  Color get onPrimary => _dark ? AppColors.darkOnPrimary : AppColors.onPrimary;
  Color get button => _dark ? AppColors.darkSurfaceContainerHighest : AppColors.surfaceContainerHighest;
}

class SurveyScaffold extends StatelessWidget {
  const SurveyScaffold({super.key, required this.title, required this.body});

  final String title;
  final Widget body;

  @override
  Widget build(BuildContext context) {
    final colors = SurveyColors.of(context);
    return Scaffold(
      backgroundColor: colors.background,
      appBar: AppBar(
        backgroundColor: colors.background,
        elevation: 0,
        title: Text(title, style: TextStyle(fontFamily: 'Manrope', fontSize: 20, fontWeight: FontWeight.w700, color: colors.text)),
        leading: IconButton(
          tooltip: MaterialLocalizations.of(context).backButtonTooltip,
          icon: Icon(LucideIcons.arrowLeft, color: colors.text),
          onPressed: () => Navigator.of(context).maybePop(),
        ),
      ),
      body: SafeArea(child: body),
    );
  }
}

/// Список с сервера: загрузка, ошибка с повтором, пустое состояние, обновление жестом.
class SurveyList<T> extends StatelessWidget {
  const SurveyList({super.key, required this.items, required this.empty, required this.onRefresh, required this.builder, this.header});

  final AsyncValue<List<T>> items;
  final String empty;
  final Future<void> Function() onRefresh;
  final List<Widget> Function(T item) builder;

  /// Над непустым списком.
  final Widget? header;

  @override
  Widget build(BuildContext context) {
    final colors = SurveyColors.of(context);
    Widget message(String text, {bool canRetry = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 64),
          child: Column(children: [
            Text(text, textAlign: TextAlign.center, style: TextStyle(color: colors.secondary)),
            if (canRetry) TextButton(onPressed: onRefresh, child: Text(AppLocalizations.of(context).translate('retry'))),
          ]),
        );
    return RefreshIndicator(
      onRefresh: onRefresh,
      child: SurveyColumn(
        children: items.when(
          skipLoadingOnRefresh: false,
          loading: () => const [Padding(padding: EdgeInsets.all(64), child: Center(child: CircularProgressIndicator()))],
          error: (error, _) => [message(errorText(context, uiError(error)), canRetry: true)],
          data: (data) => data.isEmpty ? [message(empty)] : [if (header case final header?) header, for (final item in data) ...builder(item)],
        ),
      ),
    );
  }
}

/// Прокручиваемая колонка; на планшете и ПК ограничена по ширине.
class SurveyColumn extends StatelessWidget {
  const SurveyColumn({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => CustomScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        slivers: [
          CenteredSliver(
            sliver: SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
              sliver: SliverToBoxAdapter(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 12, children: children),
              ),
            ),
          ),
        ],
      );
}
