import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../domain/indoor.dart';
import '../domain/map_point.dart';
import '../domain/routing.dart';
import '../rendering/campus_palette.dart';
import '../rendering/indoor_palette.dart';
import '../state/campus_navigation.dart';
import 'campus_sheet.dart';
import 'indoor_cards.dart';

/// Маршрут: выбор концов, обзор этапов и движение по ним.
class RoutePanel extends StatelessWidget {
  const RoutePanel({super.key, required this.nav, required this.onPick, required this.onClose, this.isLoading = false, this.onRetry});

  final CampusNavigation nav;

  /// Поле нажали: место ищут или показывают на карте.
  final ValueChanged<RouteField> onPick;
  final VoidCallback onClose;

  /// Схема проходов ещё в пути.
  final bool isLoading;

  /// Задан, если схема проходов не загрузилась.
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) => nav.stage == MapStage.navigation ? _Steps(nav: nav, onClose: onClose) : _plan(context);

  Widget _plan(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final palette = CampusPalette.of(Theme.of(context).brightness), onSurface = Theme.of(context).colorScheme.onSurface;
    final route = nav.route;
    final message = switch (nav.problem) {
      RouteProblem.same => 'campusRouteSame',
      RouteProblem.closedPlace => 'campusRouteClosedPlace',
      RouteProblem.closedWay => 'campusRouteClosedWay',
      RouteProblem.onlyStairs => 'campusRouteOnlyStairs',
      RouteProblem.none => 'campusRouteNone',
      null => nav.picking == null ? null : 'campusRoutePick',
    };
    return CampusSheet(
      leading: CampusBadge(color: palette.route, child: Icon(LucideIcons.navigation, size: 20, color: palette.route)),
      title: loc.translate('campusRoute'),
      subtitle: route == null || nav.isDemoRoute ? null : _summary(route, loc),
      warning: nav.isDemoRoute ? loc.translate('campusDemoRoute') : null,
      closeLabel: loc.translate('campusRouteClose'),
      onClose: onClose,
      actions: Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
        Row(children: [
          Expanded(
            child: Column(children: [
              _field(context, RouteField.from, nav.from),
              const SizedBox(height: 6),
              if (nav.via != null || nav.picking == RouteField.via) ...[_field(context, RouteField.via, nav.via), const SizedBox(height: 6)],
              _field(context, RouteField.to, nav.to),
            ]),
          ),
          IconButton(tooltip: loc.translate('campusRouteSwap'), onPressed: nav.swap, icon: Icon(LucideIcons.arrowDownUp, size: 18, color: onSurface)),
        ]),
        if (route != null) ...[
          const SizedBox(height: 10),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: palette.route,
              foregroundColor: palette.routeEdge,
              minimumSize: const Size(0, 48),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
            onPressed: nav.start,
            icon: const Icon(LucideIcons.navigation, size: 16),
            label: Text(loc.translate('campusRouteStart')),
          ),
        ],
      ]),
      children: [
        if (onRetry != null)
          Row(children: [
            Expanded(child: Text(loc.translate('campusRouteLoadError'), style: TextStyle(fontSize: 14, color: onSurface))),
            TextButton(onPressed: onRetry, child: Text(loc.translate('retry'))),
          ])
        else if (isLoading && nav.from != null && nav.to != null)
          Padding(
            padding: const EdgeInsets.only(top: 10, right: 8),
            child: LinearProgressIndicator(color: palette.route, semanticsLabel: loc.translate('campusRouteLoading')),
          )
        else if (message != null)
          Padding(
            padding: const EdgeInsets.only(top: 6, right: 8),
            child: Semantics(liveRegion: true, child: Text(loc.translate(message), style: TextStyle(fontSize: 14, height: 1.35, color: onSurface))),
          ),
        if (route != null && route.steps.length > 1)
          Padding(
            padding: const EdgeInsets.only(top: 6, right: 8),
            child: Wrap(spacing: 6, runSpacing: 2, children: [
              if (nav.hasWholeRoute) _stepChip(context, loc.translate('campusRouteWhole'), nav.showWholeRoute, isSelected: nav.isWholeRoute),
              for (final (i, step) in route.steps.indexed)
                _stepChip(context, _placeOfStep(step, loc), () => nav.goToStep(i), isSelected: !nav.isWholeRoute && i == nav.stepIndex),
            ]),
          ),
        Row(children: [
          Expanded(
            child: MergeSemantics(
              child: Row(children: [
                Switch(value: nav.avoidStairs, onChanged: nav.setAvoidStairs, activeTrackColor: palette.route),
                const SizedBox(width: 8),
                Flexible(child: Text(loc.translate('campusRouteNoStairs'), style: TextStyle(fontSize: 14, color: onSurface))),
              ]),
            ),
          ),
          if (nav.from != null && nav.to != null && nav.via == null && nav.picking == null)
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: palette.route, minimumSize: const Size(48, 48)),
              onPressed: () => onPick(RouteField.via),
              icon: const Icon(LucideIcons.plus, size: 16),
              label: Text(loc.translate('campusRouteVia')),
            ),
        ]),
      ],
    );
  }

  Widget _stepChip(BuildContext context, String label, VoidCallback onTap, {required bool isSelected}) {
    final palette = CampusPalette.of(Theme.of(context).brightness);
    return ChoiceChip(
      label: Text(label),
      selected: isSelected,
      showCheckmark: false,
      selectedColor: palette.route.withValues(alpha: .18),
      backgroundColor: campusChip(context),
      side: BorderSide(color: isSelected ? palette.route : Colors.transparent),
      labelStyle: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onSurface),
      onSelected: (_) => onTap(),
    );
  }

  Widget _field(BuildContext context, RouteField field, MapPoint? point) {
    final loc = AppLocalizations.of(context);
    final palette = CampusPalette.of(Theme.of(context).brightness), onSurface = Theme.of(context).colorScheme.onSurface;
    final isActive = nav.picking == field;
    final (icon, label, hint) = switch (field) {
      RouteField.from => (LucideIcons.circleDot, 'campusRouteFrom', 'campusRouteFromHint'),
      RouteField.via => (LucideIcons.moreVertical, 'campusRouteVia', 'campusRouteViaHint'),
      RouteField.to => (LucideIcons.flag, 'campusRouteTo', 'campusRouteToHint'),
    };
    final text = point == null ? loc.translate(hint) : titleOfPoint(point, loc);
    final body = Semantics(
      button: true,
      label: '${loc.translate(label)}: $text',
      excludeSemantics: true,
      onTap: () => onPick(field),
      child: Material(
        color: campusChip(context),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: isActive ? palette.route : Colors.transparent, width: 1.5)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => onPick(field),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Row(children: [
              const SizedBox(width: 12),
              Icon(icon, size: 16, color: palette.route),
              const SizedBox(width: 10),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                    Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: point == null ? FontWeight.w400 : FontWeight.w600, color: point == null ? campusSecondary(context) : onSurface)),
                    if (point != null)
                      Text(subtitleOfPoint(nav.catalog, point, loc), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: campusSecondary(context))),
                  ]),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
    if (field != RouteField.via) return body;
    // Отдельно от поля, иначе экранный диктор кнопку не найдёт
    return Row(children: [
      Expanded(child: body),
      IconButton(tooltip: loc.translate('campusRouteDropVia'), onPressed: () => nav.setStop(RouteField.via, null), icon: Icon(LucideIcons.x, size: 16, color: campusSecondary(context))),
    ]);
  }

  String _placeOfStep(RouteStep step, AppLocalizations loc) {
    final floor = step.floor;
    if (floor == null) return loc.translate('campusOutdoors');
    final building = nav.catalog.building(floor.building), name = floorName(building, floor.level, loc);
    // Корпус называется, только если их в пути несколько
    final isSingle = {for (final s in nav.route!.steps) s.floor?.building}.length == 1;
    return isSingle || building == null ? name : '${building.name.of(loc.locale.languageCode)}, $name';
  }

  /// Расстояние и время — только по утверждённым планам: у вымышленных они ничего не значат.
  String _summary(FoundRoute route, AppLocalizations loc) =>
      loc.translate('campusRouteSummary').replaceAll('{m}', '${(route.metres / 5).ceil() * 5}').replaceAll('{t}', '${(route.seconds / 60).ceil()}');
}

/// Этап за этапом. Где человек, приложение не знает, поэтому дальше он листает сам.
class _Steps extends StatelessWidget {
  const _Steps({required this.nav, required this.onClose});

  final CampusNavigation nav;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final palette = CampusPalette.of(Theme.of(context).brightness);
    final step = nav.step!, count = nav.route!.steps.length, index = nav.stepIndex, isLast = index == count - 1;
    final buttonShape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
    return CampusSheet(
      leading: CampusBadge(color: palette.route, child: Icon(_icon(step), size: 22, color: palette.route)),
      title: _instruction(step, loc),
      subtitle: '${loc.translate('campusRouteStep').replaceAll('{i}', '${index + 1}').replaceAll('{n}', '$count')} · ${step.floor == null ? loc.translate('campusOutdoors') : floorName(nav.building, step.floor!.level, loc)}',
      warning: nav.isDemoRoute ? loc.translate('campusDemoRoute') : null,
      closeLabel: loc.translate('campusRouteEnd'),
      onClose: onClose,
      actions: Column(mainAxisSize: MainAxisSize.min, children: [
        // Доля пройденных этапов, а не места человека: где он, приложение не знает
        Row(children: [
          for (var i = 0; i < count; i++)
            Expanded(
              child: Container(
                height: 4,
                margin: EdgeInsets.only(right: i == count - 1 ? 0 : 4, bottom: 10),
                decoration: BoxDecoration(color: i <= index ? palette.route : campusChip(context), borderRadius: BorderRadius.circular(2)),
              ),
            ),
        ]),
        Row(children: [
        Expanded(
          child: OutlinedButton(
            style: OutlinedButton.styleFrom(minimumSize: const Size(0, 48), shape: buttonShape, foregroundColor: Theme.of(context).colorScheme.onSurface),
            onPressed: index == 0 ? null : () => nav.goToStep(index - 1),
            child: Text(loc.translate('campusRoutePrevious')),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(0, 48), shape: buttonShape, backgroundColor: palette.route, foregroundColor: palette.routeEdge),
            onPressed: isLast ? nav.finish : () => nav.goToStep(index + 1),
            child: Text(loc.translate(isLast ? 'campusRouteFinish' : 'campusRouteNext')),
          ),
        ),
        ]),
      ]),
      children: [
        if (!isLast)
          Padding(
            padding: const EdgeInsets.only(top: 6, right: 8),
            child: Text(
              loc.translate('campusRouteThen').replaceAll('{x}', _instruction(nav.route!.steps[index + 1], loc)),
              style: TextStyle(fontSize: 14, height: 1.35, color: campusSecondary(context)),
            ),
          ),
        TextButton.icon(
          style: TextButton.styleFrom(foregroundColor: palette.route, minimumSize: const Size(48, 48), padding: const EdgeInsets.only(right: 12)),
          onPressed: nav.stop,
          icon: const Icon(LucideIcons.map, size: 16),
          label: Text(loc.translate('campusRouteStop')),
        ),
      ],
    );
  }

  IconData _icon(RouteStep step) => switch (step.end) {
        StepEnd.stairs => SpaceType.stairs.icon,
        StepEnd.lift => SpaceType.lift.icon,
        StepEnd.enter || StepEnd.exit || StepEnd.passage => SpaceType.entrance.icon,
        StepEnd.stop => LucideIcons.moreVertical,
        StepEnd.arrive => LucideIcons.flag,
      };

  String _instruction(RouteStep step, AppLocalizations loc) {
    final next = step.nextFloor, isUp = (next?.level ?? 0) > (step.floor?.level ?? 0);
    final (key, value) = switch (step.end) {
      StepEnd.stairs => (isUp ? 'campusStepStairsUp' : 'campusStepStairsDown', '${next!.level}'),
      StepEnd.lift => ('campusStepLift', '${next!.level}'),
      StepEnd.exit => ('campusStepExit', ''),
      StepEnd.enter => ('campusStepEnter', nav.catalog.building(next!.building)?.name.of(loc.locale.languageCode) ?? ''),
      StepEnd.passage => ('campusStepPassage', nav.catalog.building(next!.building)?.name.of(loc.locale.languageCode) ?? ''),
      StepEnd.stop => ('campusStepStop', nav.via == null ? '' : titleOfPoint(nav.via!, loc)),
      StepEnd.arrive => ('campusStepArrive', nav.to == null ? '' : titleOfPoint(nav.to!, loc)),
    };
    return loc.translate(key).replaceAll('{x}', value);
  }
}
