import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../../../providers/room_provider.dart';
import '../domain/campus_map.dart';
import '../domain/indoor.dart';
import '../domain/room_info.dart';
import '../rendering/campus_palette.dart';
import '../rendering/indoor_palette.dart';
import '../state/room_directory.dart';
import 'campus_sheet.dart';
import 'indoor_cards.dart';

/// Справочник аудиторий: фильтры и список по этажам. Поле поиска — в шапке экрана.
class RoomDirectoryView extends ConsumerStatefulWidget {
  const RoomDirectoryView({super.key, required this.map, required this.catalog, required this.onOpen, this.onShow, this.selectedId, this.bottomPadding = 0});

  final CampusMap map;
  final IndoorCatalog catalog;
  final ValueChanged<RoomInfo> onOpen;

  /// «На карте» в строке; null — карта и так рядом.
  final ValueChanged<RoomInfo>? onShow;

  /// Последний открытый кабинет.
  final Object? selectedId;
  final double bottomPadding;

  @override
  ConsumerState<RoomDirectoryView> createState() => _RoomDirectoryViewState();
}

class _RoomDirectoryViewState extends ConsumerState<RoomDirectoryView> {
  late final ScrollController _scroll = ScrollController(initialScrollOffset: ref.read(roomScrollProvider));

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _filter(RoomFilter value) {
    ref.read(roomFilterProvider.notifier).state = value;
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  void _reset() {
    ref.read(roomQueryProvider.notifier).state = '';
    _filter(const RoomFilter());
  }

  void _load() => ref.read(roomProvider.notifier).fetchRooms();

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final state = ref.watch(roomProvider), filter = ref.watch(roomFilterProvider), query = ref.watch(roomQueryProvider);
    ref.listen(roomQueryProvider, (_, __) => _scroll.hasClients ? _scroll.jumpTo(0) : null);
    final loaded = state.rooms;
    if (loaded == null) {
      final failure = state.failure;
      if (failure == null) return const _Skeleton();
      return _Message(
        icon: failure == RoomsFailure.offline ? LucideIcons.wifiOff : LucideIcons.alertCircle,
        title: loc.translate(failure == RoomsFailure.offline ? 'campusNoConnection' : 'campusServerBusy'),
        action: 'retry',
        onAction: _load,
      );
    }
    final rooms = [for (final r in loaded) RoomInfo.ofRoom(r, widget.catalog)];
    if (rooms.isEmpty) return _Message(icon: LucideIcons.doorClosed, title: loc.translate('roomsEmpty'), action: 'retry', onAction: _load);
    final groups = groupRooms(rooms, filter, query, widget.catalog, widget.map);
    // Заголовки и строки одним ленивым списком
    final rows = <Object>[for (final g in groups) ...[g, ...g.rooms]];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _Filters(
        rooms: rooms,
        catalog: widget.catalog,
        filter: filter,
        found: groups.fold(0, (sum, g) => sum + g.rooms.length),
        onChanged: _filter,
        onReset: filter.isEmpty && query.trim().isEmpty ? null : _reset,
      ),
      if (state.failure != null)
        Padding(
          padding: const EdgeInsets.only(left: 16, right: 8),
          child: Row(children: [
            Expanded(child: Text(loc.translate('campusRoomsStale'), style: TextStyle(fontSize: 13, color: campusSecondary(context)))),
            TextButton(onPressed: _load, child: Text(loc.translate('retry'))),
          ]),
        ),
      Expanded(
        child: rows.isEmpty
            ? _Message(icon: LucideIcons.searchX, title: loc.translate('roomsNothing'), hint: loc.translate('roomsNothingHint'), action: 'roomsReset', onAction: _reset)
            : NotificationListener<ScrollEndNotification>(
                onNotification: (n) {
                  if (n.metrics.axis == Axis.vertical) ref.read(roomScrollProvider.notifier).state = n.metrics.pixels;
                  return false;
                },
                child: RefreshIndicator(
                  onRefresh: () => ref.read(roomProvider.notifier).fetchRooms(),
                  child: ListView.builder(
                    controller: _scroll,
                    physics: const AlwaysScrollableScrollPhysics(),
                    keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                    padding: EdgeInsets.fromLTRB(8, 0, 8, 12 + widget.bottomPadding),
                    itemCount: rows.length,
                    itemBuilder: (context, i) => switch (rows[i]) {
                      final RoomInfo room => _RoomRow(room: room, catalog: widget.catalog, isSelected: room.id == widget.selectedId, onOpen: () => widget.onOpen(room), onShow: widget.onShow),
                      final RoomGroup group => _header(context, group),
                      _ => const SizedBox.shrink(),
                    },
                  ),
                ),
              ),
      ),
    ]);
  }

  Widget _header(BuildContext context, RoomGroup group) {
    final loc = AppLocalizations.of(context);
    final name = buildingName(widget.catalog, group.building, loc, isDemo: group.rooms.first.isDemo);
    return Padding(
      padding: const EdgeInsets.fromLTRB(8, 14, 8, 6),
      child: Semantics(
        header: true,
        child: Text('$name · ${floorName(widget.catalog.building(group.building), group.level, loc)}', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: campusSecondary(context))),
      ),
    );
  }
}

class _Filters extends StatelessWidget {
  const _Filters({required this.rooms, required this.catalog, required this.filter, required this.found, required this.onChanged, required this.onReset});

  final List<RoomInfo> rooms;
  final IndoorCatalog catalog;
  final RoomFilter filter;
  final int found;
  final ValueChanged<RoomFilter> onChanged;

  /// null — сбрасывать нечего.
  final VoidCallback? onReset;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final here = rooms.where((r) => filter.building == null || r.building == filter.building).toList();
    final levels = {for (final r in here) r.level}.toList()..sort();
    final types = {for (final r in here) if (r.type != null) r.type!}.toList()..sort((a, b) => a.index.compareTo(b.index));
    final building = catalog.building(filter.building);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(children: [
          _chip(context, loc.translate('roomsAllBuildings'), null),
          for (final code in buildingsOf(rooms))
            _chip(context, buildingName(catalog, code, loc, isDemo: rooms.firstWhere((r) => r.building == code).isDemo), code),
        ]),
      ),
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(children: [
          _Choice<int>(
            label: loc.translate('roomsFloor'),
            any: loc.translate('roomsAnyFloor'),
            value: filter.level,
            options: {for (final l in levels) l: floorName(building, l, loc)},
            onSelect: (v) => onChanged(filter.onLevel(v)),
          ),
          const SizedBox(width: 8),
          _Choice<SpaceType>(
            label: loc.translate('roomsType'),
            any: loc.translate('roomsAnyType'),
            value: filter.type,
            options: {for (final t in types) t: loc.translate(t.labelKey)},
            onSelect: (v) => onChanged(filter.ofType(v)),
          ),
          const SizedBox(width: 12),
          Semantics(liveRegion: true, child: Text(loc.translate('roomsFound').replaceAll('{n}', '$found'), style: TextStyle(fontSize: 13, color: campusSecondary(context)))),
          if (onReset != null) IconButton(tooltip: loc.translate('roomsReset'), onPressed: onReset, icon: Icon(LucideIcons.x, size: 18, color: campusSecondary(context))),
        ]),
      ),
    ]);
  }

  Widget _chip(BuildContext context, String label, String? code) {
    final palette = CampusPalette.of(Theme.of(context).brightness), isSelected = filter.building == code;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: isSelected,
        showCheckmark: false,
        selectedColor: palette.accent,
        backgroundColor: campusChip(context),
        side: BorderSide.none,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        labelStyle: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: isSelected ? palette.onAccent : Theme.of(context).colorScheme.onSurface),
        onSelected: (_) => onChanged(filter.inBuilding(code, rooms)),
      ),
    );
  }
}

/// Кнопка с выпадающим списком.
class _Choice<T extends Object> extends StatelessWidget {
  const _Choice({required this.label, required this.any, required this.value, required this.options, required this.onSelect});

  final String label;
  final String any;
  final T? value;
  final Map<T, String> options;
  final ValueChanged<T?> onSelect;

  @override
  Widget build(BuildContext context) {
    final palette = CampusPalette.of(Theme.of(context).brightness), onSurface = Theme.of(context).colorScheme.onSurface;
    final text = value == null ? label : options[value] ?? label;
    Widget item(String name, T? v) => MenuItemButton(
          onPressed: () => onSelect(v),
          trailingIcon: v == value ? Icon(LucideIcons.check, size: 16, color: palette.accent) : null,
          child: Text(name),
        );
    return MenuAnchor(
      style: const MenuStyle(maximumSize: WidgetStatePropertyAll(Size(320, 420))),
      menuChildren: [item(any, null), for (final e in options.entries) item(e.value, e.key)],
      builder: (context, menu, _) => Semantics(
        label: '$label: ${value == null ? any : text}',
        button: true,
        expanded: menu.isOpen,
        excludeSemantics: true,
        onTap: () => menu.isOpen ? menu.close() : menu.open(),
        child: OutlinedButton(
          style: OutlinedButton.styleFrom(
            foregroundColor: onSurface,
            minimumSize: const Size(48, 40),
            tapTargetSize: MaterialTapTargetSize.padded,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            side: BorderSide(color: value == null ? campusSecondary(context).withValues(alpha: .35) : palette.accent, width: value == null ? 1 : 1.5),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
          onPressed: () => menu.isOpen ? menu.close() : menu.open(),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Text(text, style: const TextStyle(fontSize: 14)),
            const SizedBox(width: 4),
            const Icon(LucideIcons.chevronDown, size: 16),
          ]),
        ),
      ),
    );
  }
}

class _RoomRow extends StatelessWidget {
  const _RoomRow({required this.room, required this.catalog, required this.isSelected, required this.onOpen, required this.onShow});

  final RoomInfo room;
  final IndoorCatalog catalog;
  final bool isSelected;
  final VoidCallback onOpen;
  final ValueChanged<RoomInfo>? onShow;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final palette = CampusPalette.of(Theme.of(context).brightness), onSurface = Theme.of(context).colorScheme.onSurface;
    final typeName = room.type == null ? null : loc.translate(room.type!.labelKey);
    final name = room.name?.of(loc.locale.languageCode) ?? typeName ?? loc.translate('space_classroom');
    final details = [
      // Корпус и этаж — в заголовке группы. «Кабинет» под «Кабинетом истории» ничего не добавляет
      if (typeName != null && !name.startsWith(typeName)) typeName,
      if (catalog.building(room.building)?.blockOf(room.space?.block) case final block?) block.name.of(loc.locale.languageCode),
      if (room.capacity != null) loc.translate('campusCapacity').replaceAll('{n}', '${room.capacity}'),
      if (room.isDemo) loc.translate('campusDemo'),
    ].join(' · ');
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Material(
        color: isSelected ? palette.accent.withValues(alpha: .12) : Colors.transparent,
        borderRadius: BorderRadius.circular(14),
        clipBehavior: Clip.antiAlias,
        child: Row(children: [
          Expanded(
            child: Semantics(
              selected: isSelected,
              child: InkWell(
                onTap: onOpen,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(8, 8, 8, 8),
                  child: Row(children: [
                    CampusBadge(
                      color: isSelected ? palette.accent : campusSecondary(context),
                      child: room.number == null
                          ? Icon((room.type ?? SpaceType.classroom).icon, size: 20, color: onSurface)
                          : Text(room.number!, style: TextStyle(fontFamily: 'Manrope', fontSize: 15, fontWeight: FontWeight.w800, color: isSelected ? palette.accent : onSurface)),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(name, style: TextStyle(fontSize: 15, height: 1.25, fontWeight: FontWeight.w600, color: onSurface)),
                        if (details.isNotEmpty) const SizedBox(height: 2),
                        if (details.isNotEmpty) Text(details, style: TextStyle(fontSize: 12.5, height: 1.3, color: campusSecondary(context))),
                      ]),
                    ),
                  ]),
                ),
              ),
            ),
          ),
          if (onShow != null && room.space != null)
            IconButton(tooltip: loc.translate('roomOnMap'), onPressed: () => onShow!(room), icon: Icon(LucideIcons.mapPin, size: 18, color: campusSecondary(context))),
        ]),
      ),
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.icon, required this.title, this.hint, required this.action, required this.onAction});

  final IconData icon;
  final String title;
  final String? hint;
  final String action;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) => Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 36, color: campusSecondary(context)),
            const SizedBox(height: 12),
            Semantics(liveRegion: true, child: Text(title, textAlign: TextAlign.center, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.onSurface))),
            if (hint != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(hint!, textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: campusSecondary(context)))),
            const SizedBox(height: 12),
            FilledButton.tonal(onPressed: onAction, child: Text(AppLocalizations.of(context).translate(action))),
          ]),
        ),
      );
}

/// Место под список, пока он загружается.
class _Skeleton extends StatelessWidget {
  const _Skeleton();

  @override
  Widget build(BuildContext context) {
    final color = campusChip(context);
    Widget block(double? width, double height) => Container(width: width, height: height, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(10)));
    return Semantics(
      label: AppLocalizations.of(context).translate('roomsLoading'),
      child: ListView(
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 16),
        children: [
          Row(children: [block(110, 36), const SizedBox(width: 8), block(130, 36)]),
          for (var i = 0; i < 8; i++)
            Padding(
              padding: const EdgeInsets.only(top: 16),
              child: Row(children: [
                block(44, 44),
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [block(150.0 + i % 3 * 30, 14), const SizedBox(height: 8), block(110, 10)])),
              ]),
            ),
        ],
      ),
    );
  }
}
