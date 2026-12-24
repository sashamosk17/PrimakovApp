import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../domain/indoor.dart';
import '../domain/room_info.dart';
import '../rendering/campus_palette.dart';
import '../rendering/indoor_palette.dart';
import 'campus_sheet.dart';
import 'indoor_cards.dart';
import 'room_schedule_view.dart';

/// Кабинет: одна карточка для карты, справочника, поиска и урока.
class RoomCard extends StatelessWidget {
  const RoomCard({
    super.key,
    required this.catalog,
    required this.room,
    required this.isScheduleOpen,
    required this.onSchedule,
    required this.onRoute,
    required this.onRouteFrom,
    required this.onShow,
    required this.onClose,
    this.canSwipe = false,
  });

  final IndoorCatalog catalog;
  final RoomInfo room;
  final bool isScheduleOpen;
  final VoidCallback onSchedule;
  final VoidCallback onRoute;
  final VoidCallback onRouteFrom;
  final VoidCallback onShow;
  final VoidCallback onClose;
  final bool canSwipe;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context), language = loc.locale.languageCode;
    final palette = CampusPalette.of(Theme.of(context).brightness), onSurface = Theme.of(context).colorScheme.onSurface;
    final typeName = loc.translate((room.type ?? SpaceType.classroom).labelKey);
    final name = room.name?.of(language) ?? typeName;
    final hasPlan = room.space != null, canGo = hasPlan && !room.isClosed;
    final details = [
      // Тип — только если он не повторяет название
      if (room.type != null && name != typeName) typeName,
      if (room.capacity != null) loc.translate('campusCapacity').replaceAll('{n}', '${room.capacity}'),
    ].join(' · ');
    final text = TextStyle(fontSize: 14, height: 1.35, color: onSurface);
    Widget line(String value) => Padding(padding: const EdgeInsets.only(top: 6, right: 8), child: Text(value, style: text));
    return CampusSheet(
      canSwipe: canSwipe,
      onClose: onClose,
      leading: CampusBadge(
        color: palette.accent,
        child: room.number == null
            ? Icon((room.type ?? SpaceType.classroom).icon, size: 22, color: palette.accent)
            : Text(room.number!, style: TextStyle(fontFamily: 'Manrope', fontSize: 17, fontWeight: FontWeight.w800, color: palette.accent)),
      ),
      title: name,
      subtitle: placeOfRoom(catalog, room, loc),
      actions: !canGo && !hasPlan && room.roomId == null
          ? null
          : Row(children: [
              if (canGo) ...[
                Expanded(child: _Action(label: loc.translate('roomRoute'), icon: LucideIcons.navigation, onPressed: onRoute, isMain: true)),
                const SizedBox(width: 8),
              ],
              if (room.roomId != null) ...[
                Expanded(
                  child: Semantics(
                    expanded: isScheduleOpen,
                    child: _Action(label: loc.translate('roomSchedule'), icon: isScheduleOpen ? LucideIcons.chevronUp : LucideIcons.calendar, onPressed: onSchedule),
                  ),
                ),
                const SizedBox(width: 8),
              ],
              if (hasPlan)
                IconButton.filledTonal(
                  tooltip: loc.translate('roomOnMap'),
                  onPressed: onShow,
                  style: IconButton.styleFrom(backgroundColor: campusChip(context), foregroundColor: onSurface, minimumSize: const Size(48, 48), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                  icon: const Icon(LucideIcons.mapPin, size: 18),
                ),
            ]),
      children: [
        if (isScheduleOpen && room.roomId != null) RoomScheduleView(roomId: room.roomId!),
        if (room.isClosed) line(loc.translate('campusClosedPlace')),
        if (details.isNotEmpty) line(details),
        // Описание на одном языке: в другом оно было бы непонятным
        if (room.description case final d? when d.trim().isNotEmpty && language == 'ru') line(d.trim()),
        if (!hasPlan) line(loc.translate('roomNoPlan')),
        if (canGo)
          TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: palette.route, minimumSize: const Size(48, 48), padding: const EdgeInsets.only(right: 12)),
            onPressed: onRouteFrom,
            icon: const Icon(LucideIcons.circleDot, size: 16),
            label: Text(loc.translate('roomRouteFrom')),
          ),
        if (room.isDemo) DemoNotice(loc.translate(hasPlan ? 'campusDemoRoom' : 'roomDemo')),
      ],
    );
  }
}

class _Action extends StatelessWidget {
  const _Action({required this.label, required this.icon, required this.onPressed, this.isMain = false});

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
      label: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
    );
  }
}
