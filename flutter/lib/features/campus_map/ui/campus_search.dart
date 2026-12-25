import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../domain/campus_map.dart';
import '../domain/campus_search.dart';
import '../domain/indoor.dart';
import '../domain/indoor_search.dart';
import '../rendering/campus_palette.dart';
import '../rendering/indoor_palette.dart';
import 'campus_category_style.dart';
import 'campus_sheet.dart';
import 'indoor_cards.dart';

class CampusSearchField extends StatelessWidget {
  const CampusSearchField({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.isOpen,
    required this.onBack,
    required this.onClear,
    required this.onSubmit,
    this.onTap,
    this.hint,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final bool isOpen;
  final VoidCallback onBack;
  final VoidCallback onClear;

  /// «Найти» на клавиатуре.
  final VoidCallback onSubmit;

  /// Нажатие на поле. Фокус, который вернула система, сюда не попадает.
  final VoidCallback? onTap;

  /// Что ищут, если это не весь кампус.
  final String? hint;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final secondary = theme.brightness == Brightness.dark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    return Material(
      type: MaterialType.transparency,
      child: Container(
        constraints: const BoxConstraints(minHeight: 52),
        decoration: campusSurface(context, radius: 18),
        child: Row(children: [
          IconButton(
            tooltip: MaterialLocalizations.of(context).backButtonTooltip,
            onPressed: onBack,
            icon: Icon(LucideIcons.arrowLeft, size: 20, color: theme.colorScheme.onSurface),
          ),
          Expanded(
            child: TextField(
              controller: controller,
              focusNode: focusNode,
              textInputAction: TextInputAction.search,
              // Пустой результат не закрывает клавиатуру: запрос можно сразу поправить
              onEditingComplete: onSubmit,
              onTap: onTap,
              style: TextStyle(fontSize: 15, color: theme.colorScheme.onSurface),
              decoration: InputDecoration(
                hintText: hint ?? loc.translate('campusMapSearch'),
                hintStyle: TextStyle(fontSize: 15, color: secondary),
                filled: false,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                contentPadding: const EdgeInsets.symmetric(vertical: 14),
              ),
            ),
          ),
          if (isOpen)
            IconButton(
              tooltip: loc.translate('close'),
              onPressed: onClear,
              icon: Icon(LucideIcons.x, size: 18, color: secondary),
            )
          else
            const SizedBox(width: 12),
        ]),
      ),
    );
  }
}

/// Найденное место: объект территории или помещение.
sealed class CampusPlace {
  const CampusPlace();
}

class ObjectPlace extends CampusPlace {
  const ObjectPlace(this.hit);
  final CampusSearchHit hit;
}

class SpacePlace extends CampusPlace {
  const SpacePlace(this.space);
  final IndoorSpace space;
}

class EntrancePlace extends CampusPlace {
  const EntrancePlace(this.place);
  final MapPlace place;
}

/// Объекты и помещения одним списком: ближе к запросу — выше, при равенстве — объект.
List<CampusPlace> searchPlaces(CampusMap map, IndoorCatalog catalog, String query, {bool isPicking = false}) {
  final words = searchWords(query);
  // Концом маршрута бывает только то, до чего есть проходы
  bool isReachable(CampusObject o) => !isPicking || catalog.buildingOfObject(o.id) != null;
  final found = <(double, CampusPlace)>[
    if (words.isNotEmpty || isPicking)
      for (final p in catalog.places)
        if (words.fold(0.0, (sum, w) => sum + wordDistance(w, p.name.all.expand(searchWords))) case final score when score.isFinite)
          (score + (p.kind == PlaceKind.mainEntrance ? 0 : .05), EntrancePlace(p)),
    for (final h in searchCampus(map, query)) if (isReachable(h.object)) (h.score + (words.isEmpty ? 1 : 0), ObjectPlace(h)),
    for (final h in searchSpaces(catalog, map, query)) (h.score + .1, SpacePlace(h.space)),
  ];
  final order = {for (final (i, f) in found.indexed) f.$2: i};
  found.sort((a, b) => a.$1 != b.$1 ? a.$1.compareTo(b.$1) : order[a.$2]!.compareTo(order[b.$2]!));
  return [for (final (_, place) in found) place];
}

class CampusSearchResults extends StatelessWidget {
  const CampusSearchResults({
    super.key,
    required this.map,
    required this.catalog,
    required this.query,
    required this.onSelect,
    required this.onSelectSpace,
    required this.onSelectPlace,
    this.isPicking = false,
    this.onRetry,
  });

  final CampusMap map;
  final IndoorCatalog catalog;
  final String query;
  final ValueChanged<String> onSelect;
  final ValueChanged<IndoorSpace> onSelectSpace;
  final ValueChanged<MapPlace> onSelectPlace;

  /// Выбирается конец маршрута.
  final bool isPicking;

  /// Задан, если список помещений не загрузился.
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final secondary = campusSecondary(context);
    final found = searchPlaces(map, catalog, query, isPicking: isPicking);
    final isAsking = isPicking && query.trim().isEmpty;
    return Material(
      type: MaterialType.transparency,
      child: Container(
        clipBehavior: Clip.antiAlias,
        decoration: campusSurface(context, radius: 18),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (found.isEmpty)
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Semantics(
                  liveRegion: true,
                  child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Text(loc.translate(isAsking ? 'campusRoutePickTitle' : 'campusMapNothing'), style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: theme.colorScheme.onSurface)),
                    const SizedBox(height: 4),
                    Text(loc.translate(isPicking ? 'campusRoutePickHint' : 'campusMapNothingHint'), style: TextStyle(fontSize: 13, height: 1.35, color: secondary)),
                  ]),
                ),
              ),
            )
          else
            Flexible(
              child: ListView.builder(
                shrinkWrap: true,
                padding: const EdgeInsets.symmetric(vertical: 6),
                keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                itemCount: found.length,
                itemBuilder: (context, index) => switch (found[index]) {
                  ObjectPlace(:final hit) => _object(context, hit),
                  SpacePlace(:final space) => _space(context, space),
                  EntrancePlace(:final place) => _entrance(context, place),
                },
              ),
            ),
          if (onRetry != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 8, 4),
              child: Row(children: [
                Expanded(child: Text(loc.translate('campusRoomsOffline'), style: TextStyle(fontSize: 13, color: secondary))),
                TextButton(onPressed: onRetry, child: Text(loc.translate('retry'))),
              ]),
            ),
        ]),
      ),
    );
  }

  Widget _object(BuildContext context, CampusSearchHit hit) {
    final CampusSearchHit(:object, :reason) = hit;
    final loc = AppLocalizations.of(context), language = loc.locale.languageCode;
    final parent = object.parentId == null ? null : map.objectById(object.parentId!);
    return _tile(
      context,
      icon: Icon(object.category.icon, size: 20, color: CampusPalette.of(Theme.of(context).brightness).category(object.category)),
      title: _marked(object.name.of(language), query),
      subtitle: TextSpan(children: [
        if (reason != null) ...[_marked(reason.of(language), query), const TextSpan(text: ' · ')],
        TextSpan(text: parent?.short.of(language) ?? loc.translate(object.category.labelKey)),
      ]),
      onTap: () => onSelect(object.id),
    );
  }

  Widget _space(BuildContext context, IndoorSpace space) {
    final loc = AppLocalizations.of(context);
    final isDemo = catalog.building(space.building)?.isDemo ?? false;
    return _tile(
      context,
      icon: Icon(space.type.icon, size: 20, color: campusSecondary(context)),
      title: _marked(titleOf(space, loc), query),
      // Корпус и этаж — всегда: номера в разных корпусах повторяются
      subtitle: TextSpan(text: [placeOf(catalog, space, loc), if (isDemo) loc.translate('campusDemo')].join(' · ')),
      onTap: () => onSelectSpace(space),
    );
  }

  Widget _entrance(BuildContext context, MapPlace place) {
    final loc = AppLocalizations.of(context);
    return _tile(
      context,
      icon: Icon(SpaceType.entrance.icon, size: 20, color: CampusPalette.of(Theme.of(context).brightness).route),
      title: _marked(place.name.of(loc.locale.languageCode), query),
      subtitle: TextSpan(text: [placeOfEntrance(catalog, place, loc), if (place.isDemo) loc.translate('campusDemo')].join(' · ')),
      onTap: () => onSelectPlace(place),
    );
  }

  Widget _tile(BuildContext context, {required Widget icon, required TextSpan title, required TextSpan subtitle, required VoidCallback onTap}) => ListTile(
        minVerticalPadding: 8,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16),
        leading: icon,
        title: Text.rich(title, style: TextStyle(fontSize: 15, color: Theme.of(context).colorScheme.onSurface)),
        subtitle: Text.rich(subtitle, style: TextStyle(fontSize: 12.5, color: campusSecondary(context))),
        onTap: onTap,
      );

  /// Совпавшая часть — жирным.
  static TextSpan _marked(String name, String query) {
    final needle = query.trim().toLowerCase().replaceAll('ё', 'е');
    final at = needle.isEmpty ? -1 : name.toLowerCase().replaceAll('ё', 'е').indexOf(needle);
    if (at < 0) return TextSpan(text: name);
    final end = at + needle.length;
    return TextSpan(children: [
      TextSpan(text: name.substring(0, at)),
      TextSpan(text: name.substring(at, end), style: const TextStyle(fontWeight: FontWeight.w700)),
      TextSpan(text: name.substring(end)),
    ]);
  }
}
