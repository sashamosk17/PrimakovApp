import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../domain/indoor.dart';
import '../domain/map_point.dart';
import '../domain/room_info.dart';
import '../rendering/campus_palette.dart';
import '../rendering/indoor_palette.dart';
import 'campus_sheet.dart';

/// «Демо-корпус 1 · Блок А · 2 этаж».
String placeOf(IndoorCatalog catalog, IndoorSpace space, AppLocalizations loc) => placeOfRoom(catalog, RoomInfo.ofSpace(space, catalog), loc);

String placeOfRoom(IndoorCatalog catalog, RoomInfo room, AppLocalizations loc) {
  final building = catalog.building(room.building);
  return [
    buildingName(catalog, room.building, loc, isDemo: room.isDemo),
    building?.blockOf(room.space?.block)?.name.of(loc.locale.languageCode),
    floorName(building, room.level, loc),
  ].nonNulls.join(' · ');
}

/// Имя корпуса для человека. Код вроде DEMO-1 на экран не попадает, даже если планы не загрузились.
String buildingName(IndoorCatalog catalog, String code, AppLocalizations loc, {required bool isDemo}) =>
    catalog.building(code)?.name.of(loc.locale.languageCode) ??
    (isDemo ? loc.translate('roomsDemoBuilding').replaceAll('{x}', code.replaceAll(RegExp(r'\D'), '')).trim() : loc.translate('roomsBuilding').replaceAll('{x}', code));

String floorName(IndoorBuilding? building, int level, AppLocalizations loc) {
  final name = building?.floors.where((f) => f.level == level).firstOrNull?.name.of(loc.locale.languageCode) ?? '$level';
  // У «Цокольного» слово «этаж» лишнее
  return int.tryParse(name) == null ? name : loc.translate('campusFloor').replaceAll('{n}', name);
}

/// Короткое имя: «205, Лаборатория робототехники».
String titleOf(IndoorSpace space, AppLocalizations loc) =>
    [space.number, space.name?.of(loc.locale.languageCode) ?? loc.translate(space.type.labelKey)].nonNulls.join(', ');

/// Имя конца маршрута.
String titleOfPoint(MapPoint point, AppLocalizations loc) => switch (point) {
      SpacePoint(:final space) => titleOf(space, loc),
      PlacePoint(:final place) => place.name.of(loc.locale.languageCode),
      BuildingPoint(:final value) => value.name.of(loc.locale.languageCode),
    };

/// Где он: корпус и этаж, корпус входа или «Любой вход».
String subtitleOfPoint(IndoorCatalog catalog, MapPoint point, AppLocalizations loc) => switch (point) {
      SpacePoint(:final space) => placeOf(catalog, space, loc),
      PlacePoint(:final place) => placeOfEntrance(catalog, place, loc),
      BuildingPoint() => loc.translate('campusAnyEntrance'),
    };

String placeOfEntrance(IndoorCatalog catalog, MapPlace place, AppLocalizations loc) =>
    catalog.building(place.building)?.name.of(loc.locale.languageCode) ?? loc.translate('campusOutdoors');

/// Вход, выбранный на карте.
class PlaceCard extends StatelessWidget {
  const PlaceCard({super.key, required this.catalog, required this.place, required this.onRoute, required this.onRouteFrom, required this.onClose, this.canSwipe = false});

  final IndoorCatalog catalog;
  final MapPlace place;
  final VoidCallback onRoute;
  final VoidCallback onRouteFrom;
  final VoidCallback onClose;
  final bool canSwipe;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context), palette = CampusPalette.of(Theme.of(context).brightness);
    return CampusSheet(
      canSwipe: canSwipe,
      onClose: onClose,
      leading: CampusBadge(color: palette.route, child: Icon(SpaceType.entrance.icon, size: 22, color: palette.route)),
      title: place.name.of(loc.locale.languageCode),
      subtitle: placeOfEntrance(catalog, place, loc),
      actions: Row(children: [
        Expanded(child: CampusAction(label: loc.translate('roomRouteFrom'), icon: LucideIcons.navigation, onPressed: onRouteFrom, isMain: true)),
        const SizedBox(width: 8),
        Expanded(child: CampusAction(label: loc.translate('campusRouteHere'), icon: LucideIcons.flag, onPressed: onRoute)),
      ]),
      children: [if (place.isDemo) DemoNotice(loc.translate('campusDemoPlace'))],
    );
  }
}

/// Кнопка в карточке: синяя — главное действие, серая — остальные.
class CampusAction extends StatelessWidget {
  const CampusAction({super.key, required this.label, required this.icon, required this.onPressed, this.isMain = false});

  final String label;
  final IconData icon;
  final VoidCallback onPressed;
  final bool isMain;

  @override
  Widget build(BuildContext context) {
    final palette = CampusPalette.of(Theme.of(context).brightness);
    return FilledButton.icon(
      style: FilledButton.styleFrom(
        backgroundColor: isMain ? palette.route : campusChip(context),
        foregroundColor: isMain ? palette.routeEdge : Theme.of(context).colorScheme.onSurface,
        minimumSize: const Size(0, 48),
        padding: const EdgeInsets.symmetric(horizontal: 10),
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
      onPressed: onPressed,
      icon: Icon(icon, size: 16),
      label: FittedBox(fit: BoxFit.scaleDown, child: Text(label, maxLines: 1)),
    );
  }
}

/// Здание открыто внутри, помещение не выбрано.
class IndoorBar extends StatelessWidget {
  const IndoorBar({super.key, required this.building, required this.level, required this.onLeave, this.onRetry});

  final IndoorBuilding building;
  final int level;
  final VoidCallback onLeave;

  /// Задан, если план этажа не загрузился.
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final accent = CampusPalette.of(Theme.of(context).brightness).accent;
    return CampusSheet(
      leading: CampusBadge(color: accent, child: Icon(LucideIcons.layers, size: 22, color: accent)),
      title: building.name.of(loc.locale.languageCode),
      subtitle: floorName(building, level, loc),
      closeLabel: loc.translate('campusLeaveBuilding'),
      onClose: onLeave,
      children: [
        if (onRetry != null)
          Row(children: [
            Expanded(child: Text(loc.translate('campusPlanError'), style: TextStyle(fontSize: 14, color: Theme.of(context).colorScheme.onSurface))),
            TextButton(onPressed: onRetry, child: Text(loc.translate('retry'))),
          ]),
        if (building.isDemo) DemoNotice(loc.translate('campusDemoPlan')),
      ],
    );
  }
}

/// Этажи столбиком, верхний сверху — как в самом здании.
class FloorSwitcher extends StatelessWidget {
  const FloorSwitcher({super.key, required this.building, required this.level, required this.onSelect, this.isLoading = false, this.marked = const {}});

  final IndoorBuilding building;
  final int level;
  final ValueChanged<int> onSelect;
  final bool isLoading;

  /// Этажи, по которым идёт маршрут.
  final Set<int> marked;

  static const double _side = 48;
  static const double width = _side + 2;
  static double heightOf(IndoorBuilding building) => building.floors.length * _side + 2;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context), theme = Theme.of(context);
    final palette = CampusPalette.of(theme.brightness);
    return Material(
      type: MaterialType.transparency,
      child: Container(
        width: width,
        decoration: campusSurface(context, radius: 18),
        clipBehavior: Clip.antiAlias,
        child: SingleChildScrollView(
          reverse: true,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            for (final f in building.floors.reversed)
              Semantics(
                button: true,
                selected: f.level == level,
                label: floorName(building, f.level, loc),
                excludeSemantics: true,
                onTap: () => onSelect(f.level),
                child: InkWell(
                  onTap: () => onSelect(f.level),
                  child: SizedBox.square(
                    dimension: _side,
                    child: Center(
                      child: AnimatedContainer(
                        duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 180),
                        width: 38,
                        height: 38,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: f.level == level ? palette.accent : palette.accent.withValues(alpha: 0), borderRadius: BorderRadius.circular(12)),
                        child: f.level == level && isLoading
                            ? SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: palette.onAccent))
                            : Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
                                Text(
                                  f.name.of(loc.locale.languageCode),
                                  textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.4),
                                  maxLines: 1,
                                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: f.level == level ? palette.onAccent : theme.colorScheme.onSurface),
                                ),
                                if (marked.contains(f.level))
                                  Positioned(
                                    right: -9,
                                    top: -3,
                                    child: Container(width: 7, height: 7, decoration: BoxDecoration(color: f.level == level ? palette.onAccent : palette.route, shape: BoxShape.circle)),
                                  ),
                              ]),
                      ),
                    ),
                  ),
                ),
              ),
          ]),
        ),
      ),
    );
  }
}

/// Кнопка в карточке корпуса.
class EnterBuildingButton extends StatelessWidget {
  const EnterBuildingButton({super.key, required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: double.infinity,
        child: FilledButton.icon(
          style: FilledButton.styleFrom(
            backgroundColor: Theme.of(context).brightness == Brightness.dark ? AppColors.darkPrimary : AppColors.primaryAccent,
            foregroundColor: CampusPalette.of(Theme.of(context).brightness).onAccent,
            minimumSize: const Size(0, 48),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          ),
          onPressed: onPressed,
          icon: const Icon(LucideIcons.layers, size: 18),
          label: Text(AppLocalizations.of(context).translate('campusEnterBuilding')),
        ),
      );
}
