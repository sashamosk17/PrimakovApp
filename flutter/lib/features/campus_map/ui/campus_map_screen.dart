import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../../../providers/room_provider.dart';
import '../data/campus_map_repository.dart';
import '../data/indoor_repository.dart';
import '../domain/campus_map.dart';
import '../domain/indoor.dart';
import '../domain/map_point.dart';
import '../domain/room_info.dart';
import '../domain/routing.dart';
import '../rendering/campus_palette.dart';
import '../state/campus_navigation.dart';
import '../state/room_directory.dart';
import 'campus_map_view.dart';
import 'campus_object_card.dart';
import 'campus_search.dart';
import 'campus_sheet.dart';
import 'indoor_cards.dart';
import 'room_card.dart';
import 'room_directory_view.dart';
import 'room_schedule_view.dart';
import 'route_panel.dart';

/// Показывать ли подписи: выбор живёт до закрытия приложения.
final campusLabelsProvider = StateProvider<bool>((_) => true);

/// Карта территории гимназии: карта во весь экран, поиск сверху, карточка объекта снизу.
class CampusMapScreen extends ConsumerWidget {
  const CampusMapScreen({super.key, this.roomId, this.date, this.startsRoute = false});

  /// Кабинет, который надо сразу показать: из расписания или списка кабинетов.
  final String? roomId;

  /// День, на который смотрели урок: расписание кабинета открывается на нём.
  final DateTime? date;

  /// Сразу строить маршрут к [roomId]: остаётся выбрать, откуда идти.
  final bool startsRoute;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = CampusPalette.of(Theme.of(context).brightness);
    final loc = AppLocalizations.of(context);
    return Scaffold(
      backgroundColor: palette.terrain,
      resizeToAvoidBottomInset: false,
      body: ref.watch(campusMapProvider).when(
            data: (map) => _CampusMapBody(map: map, roomId: roomId, date: date, startsRoute: startsRoute),
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (_, __) => SafeArea(
              child: Column(children: [
                const Align(alignment: Alignment.centerLeft, child: BackButton()),
                Expanded(
                  child: Center(
                    child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Text(loc.translate('campusMapError')),
                      const SizedBox(height: 12),
                      FilledButton(onPressed: () => ref.invalidate(campusMapProvider), child: Text(loc.translate('retry'))),
                    ]),
                  ),
                ),
              ]),
            ),
          ),
    );
  }
}

class _CampusMapBody extends ConsumerStatefulWidget {
  const _CampusMapBody({required this.map, this.roomId, this.date, required this.startsRoute});

  final CampusMap map;
  final String? roomId;
  final DateTime? date;
  final bool startsRoute;

  @override
  ConsumerState<_CampusMapBody> createState() => _CampusMapBodyState();
}

class _CampusMapBodyState extends ConsumerState<_CampusMapBody> {
  static const double _margin = 12;
  static const double _panelWidth = 380;

  final GlobalKey<CampusMapViewState> _view = GlobalKey();

  final CampusNavigation _nav = CampusNavigation();

  /// Новый на каждую карточку: уходящая и новая какое-то время в дереве вместе.
  GlobalKey _card = GlobalKey();
  Object? _cardId;

  /// Последний загруженный план открытого корпуса: он остаётся на экране, пока грузится следующий этаж.
  FloorPlan? _plan;

  /// Здание, к которому приблизились: план нужен раньше, чем оно откроется.
  IndoorBuilding? _approached;

  /// Кабинет, с которым открыли экран, пока он не показан.
  late String? _awaitedRoom = widget.roomId;
  ProviderSubscription<AsyncValue<RouteGraph>>? _graph;
  final GlobalKey _header = GlobalKey();
  final GlobalKey _notice = GlobalKey();

  /// Места под шапкой и подписью об источнике: их высота зависит от размера шрифта.
  List<Rect> _measured = const [];
  final TextEditingController _query = TextEditingController();
  final FocusNode _searchFocus = FocusNode();
  double _cardHeight = 0;
  bool _isSearching = false;

  /// Справочник аудиторий: на телефоне вместо карты, на широком экране рядом с ней.
  bool _isDirectory = false;
  late final TextEditingController _roomQuery = TextEditingController(text: ref.read(roomQueryProvider));
  final FocusNode _roomFocus = FocusNode();

  /// Кабинет, открытый из справочника последним: он подсвечен в списке, а «назад» с его карточки ведёт к списку.
  Object? _lastRoom;

  /// Открытый кабинет, которого нет на планах: карте показать нечего.
  RoomInfo? _unplaced;
  bool _isScheduleOpen = false;

  SpaceId? _shownSpace;

  /// Высота шапки на общем виде: под карточкой шапка ниже, а общий вид от этого меняться не должен.
  double _homeHeader = 0;

  @override
  void initState() {
    super.initState();
    _query.addListener(() => setState(() {}));
    _roomQuery.addListener(_onRoomQuery);
    _searchFocus.addListener(() {
      if (!_searchFocus.hasFocus) return;
      if (_searchPause?.isActive ?? false) return _searchFocus.unfocus();
      setState(() => _isSearching = true);
    });
    _nav.addListener(_onNavigation);
    ref.listenManual(indoorCatalogProvider, _onCatalog, fireImmediately: true);
    // Дата живёт, пока открыта карта: при переходе между кабинетами и карточками она не сбрасывается
    ref.listenManual(roomDayProvider, (_, __) {});
    if (widget.date case final date?) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) ref.read(roomDayProvider.notifier).state = DateTime.utc(date.year, date.month, date.day);
      });
    }
  }

  void _onRoomQuery() {
    if (_roomQuery.text != ref.read(roomQueryProvider)) ref.read(roomQueryProvider.notifier).state = _roomQuery.text;
  }

  // ——— Справочник ———

  void _setMode({required bool isDirectory}) {
    if (_isSearching) _closeSearch();
    _roomFocus.unfocus();
    if (isDirectory == _isDirectory) return;
    setState(() {
      _isDirectory = isDirectory;
      _unplaced = null;
    });
    // Не ждём: прежний список виден сразу, неудача показывается над ним
    if (isDirectory) unawaited(ref.read(roomProvider.notifier).fetchRooms());
  }

  bool get _isWide => MediaQuery.sizeOf(context).width >= 840;

  void _openRoom(RoomInfo room) {
    _roomFocus.unfocus();
    setState(() => _lastRoom = room.id);
    if (!_isWide) return unawaited(_showRoomSheet(room));
    if (_nav.isRouting) _nav.closeRoute();
    _nav.selectSpace(room.space);
    setState(() => _unplaced = room.space == null ? room : null);
  }

  /// На телефоне карточка поверх списка: закрыл — список на том же месте.
  Future<void> _showRoomSheet(RoomInfo opened) {
    void then(VoidCallback action) {
      Navigator.of(context).pop();
      action();
    }

    var isScheduleOpen = false;
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      elevation: 0,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheet) => Consumer(builder: (context, ref, _) {
          final catalog = ref.watch(indoorCatalogProvider).valueOrNull ?? _nav.catalog, room = opened.placedOn(catalog);
          return Padding(
          padding: EdgeInsets.fromLTRB(_margin, 0, _margin, _margin + MediaQuery.viewPaddingOf(context).bottom),
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .85),
            child: RoomCard(
              catalog: catalog,
              room: room,
              isScheduleOpen: isScheduleOpen,
              onSchedule: () => setSheet(() => isScheduleOpen = !isScheduleOpen),
              onRoute: () => then(() => _routeWith(RouteField.to, room)),
              onRouteFrom: () => then(() => _routeWith(RouteField.from, room)),
              onShow: () => then(() => _showOnMap(room)),
              onClose: () => Navigator.of(context).pop(),
            ),
          ),
          );
        }),
      ),
    );
  }

  void _showOnMap(RoomInfo room) {
    _setMode(isDirectory: false);
    if (_nav.isRouting) _nav.closeRoute();
    setState(() => _lastRoom = room.id);
    _nav.selectSpace(room.space);
  }

  void _routeWith(RouteField field, RoomInfo room) {
    _setMode(isDirectory: false);
    _planRoute(field, SpacePoint(room.space!));
  }

  void _planRoute(RouteField field, MapPoint point) => field == RouteField.from ? _nav.plan(from: point) : _nav.plan(to: point);

  void _onNavigation() {
    if (_nav.stage != MapStage.overview) _unplaced = null;
    if (_nav.building != null) _approached = null;
    if (_nav.space?.id != _shownSpace) {
      _shownSpace = _nav.space?.id;
      _isScheduleOpen = false;
    }
    // Схема проходов нужна только тем, кто строит маршрут
    if (_nav.isRouting) {
      _graph ??= ref.listenManual(routeGraphProvider, (_, next) {
        if (next case AsyncData(:final value)) _nav.updateData(graph: value);
        if (mounted) setState(() {});
      }, fireImmediately: true);
    }
    if (mounted) setState(() {});
  }

  void _onCatalog(AsyncValue<IndoorCatalog>? _, AsyncValue<IndoorCatalog> next) {
    if (next.isLoading) return;
    if (next case AsyncData(:final value)) _nav.updateData(catalog: value);
    if (_unplaced?.placedOn(_nav.catalog).space case final space?) {
      _unplaced = null;
      _nav.selectSpace(space);
    }
    final room = _awaitedRoom;
    if (room == null) return;
    if (next.hasError) return _say('campusRoomsOffline', onRetry: () => ref.invalidate(indoorCatalogProvider));
    _awaitedRoom = null;
    final space = _nav.catalog.spaceOfRoom(room);
    if (space == null) return _say('campusRoomMissing');
    _nav.selectSpace(space);
    if (widget.startsRoute && !space.isClosed) _nav.plan(to: SpacePoint(space));
  }

  void _say(String key, {VoidCallback? onRetry}) => WidgetsBinding.instance
    // Нажатие само по себе кадра не вызывает: без этого сообщение ждало бы следующего движения
    ..ensureVisualUpdate()
    ..addPostFrameCallback((_) {
        if (!mounted) return;
        final loc = AppLocalizations.of(context);
        final messenger = _messenger = ScaffoldMessenger.of(context);
        // Повторная неудача заменяет сообщение, а не встаёт за ним в очередь
        if (_message != null) messenger.removeCurrentSnackBar();
        final message = _message = messenger.showSnackBar(SnackBar(
          content: Text(loc.translate(key)),
          action: onRetry == null ? null : SnackBarAction(label: loc.translate('retry'), onPressed: onRetry),
        ));
        message.closed.then((_) {
          if (_message == message) _message = null;
        });
      });

  ScaffoldMessengerState? _messenger;
  ScaffoldFeatureController<SnackBar, SnackBarClosedReason>? _message;

  /// Сообщение с кнопкой само не исчезает, а «Повторить» без карты повторять нечего.
  void _dropMessage() {
    final messenger = _messenger;
    if (_message == null || messenger == null) return;
    // Дерево сейчас разбирается, менять его можно только после кадра
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (messenger.mounted) messenger.removeCurrentSnackBar();
    });
  }

  @override
  void dispose() {
    _dropMessage();
    _searchPause?.cancel();
    _nav.dispose();
    _query.dispose();
    _searchFocus.dispose();
    _roomQuery.dispose();
    _roomFocus.dispose();
    super.dispose();
  }

  void _select(String? id) {
    final isFromSearch = _isSearching;
    if (isFromSearch) _closeSearch();
    // Случайное нажатие на территорию не должно обрывать маршрут, а поиск — осознанный выбор
    if (_nav.isRouting) {
      if (_nav.picking case final field? when id != null) {
        final object = widget.map.objectById(id);
        final building = _nav.catalog.buildingOfObject(id) ?? _nav.catalog.buildingOfObject(object?.parentId);
        return building == null ? _say('campusNoWay') : _nav.setStop(field, BuildingPoint(building));
      }
      if (!isFromSearch) return;
      _nav.closeRoute();
    }
    if (id == _nav.objectId && _nav.building == null) {
      if (isFromSearch && id != null) _view.currentState?.focusOn(id);
      return;
    }
    if (id != null) HapticFeedback.selectionClick();
    _nav.selectObject(id);
  }

  void _selectSpace(IndoorSpace? space) {
    final isFromSearch = _isSearching;
    if (isFromSearch) _closeSearch();
    if (isFromSearch && _nav.isRouting && _nav.picking == null) _nav.closeRoute();
    if (space != null && space.id == _nav.space?.id) return _view.currentState?.refocus();
    if (space != null) HapticFeedback.selectionClick();
    if (space == null && _nav.space == null) return;
    // Выбрали на карте: «назад» ведёт по карте, а не в справочник
    _lastRoom = null;
    _nav.selectSpace(space);
  }

  void _selectPlace(MapPlace place) {
    if (_isSearching) _closeSearch();
    if (_nav.isRouting && _nav.picking == null) return;
    HapticFeedback.selectionClick();
    _nav.selectPlace(place);
  }

  void _onTapSpace(String? key) {
    final building = _nav.building;
    if (building == null) return;
    _selectSpace(key == null ? null : _nav.catalog.space((building: building.code, key: key)));
  }

  void _pick(RouteField field) {
    _nav.pick(field);
    _openSearch();
  }

  void _openSearch() {
    _searchPause?.cancel();
    _searchFocus.requestFocus();
  }

  /// Размеры известны только после раскладки: по ним карта решает, где свободное место.
  void _measure(Duration _) {
    if (!mounted) return;
    final height = _card.currentContext?.size?.height ?? 0;
    // Относительно экрана карты: во время перехода между экранами она ещё едет
    final screen = context.findRenderObject();
    final areas = [
      for (final key in [_header, _notice])
        if (key.currentContext?.findRenderObject() case final RenderBox box when box.hasSize) box.localToGlobal(Offset.zero, ancestor: screen) & box.size,
    ];
    if (height != _cardHeight || !listEquals(areas, _measured)) {
      setState(() {
        _cardHeight = height;
        _measured = areas;
      });
    }
  }

  void _overview() {
    if (_nav.route != null) return _view.currentState?.refocus();
    if (_nav.building != null) return _view.currentState?.showFloor();
    // Сначала общий вид: он забывает прежнее место, и снятие выбора камеру уже не тронет
    _view.currentState?.showAll();
    _select(null);
  }

  void _submitSearch() {
    if (_query.text.trim().isEmpty) return;
    switch (searchPlaces(widget.map, _nav.catalog, _query.text, isPicking: _nav.picking != null).firstOrNull) {
      case ObjectPlace(:final hit):
        _select(hit.object.id);
      case SpacePlace(:final space):
        _selectSpace(space);
      case EntrancePlace(:final place):
        _selectPlace(place);
      case null:
        return;
    }
  }

  void _closeSearch() {
    _query.clear();
    _searchFocus.unfocus();
    // С включённым экранным диктором браузер возвращает фокус в поле сразу после нажатия в списке, и поиск открывался бы снова.
    // Запрет фокуса у самого узла не помогает: TextField снимает его при каждой перестройке
    _searchPause?.cancel();
    _searchPause = Timer(const Duration(milliseconds: 500), () {});
    setState(() => _isSearching = false);
  }

  Timer? _searchPause;

  /// Открыли ради одного кабинета и ничего больше не трогали: «назад» возвращает туда, откуда пришли.
  bool get _isAtEntry {
    if (widget.roomId == null) return false;
    if (_nav.stage == MapStage.room) return _nav.space?.roomId == widget.roomId;
    return widget.startsRoute && _nav.stage == MapStage.routePlanning && _nav.from == null && _leadsToEntry;
  }

  /// Маршрут ведёт к кабинету, ради которого открыли карту.
  bool get _leadsToEntry => switch (_nav.to) { SpacePoint(:final space) => space.roomId != null && space.roomId == widget.roomId, _ => false };

  /// Маршрут к кабинету урока закрывают, а не кабинет: остаётся его карточка.
  void _closeRoute() => widget.startsRoute && _leadsToEntry ? _nav.finish() : _nav.closeRoute();

  bool get _canLeave => !_isSearching && !_isDirectory && (_nav.stage == MapStage.overview || _isAtEntry);

  void _back() {
    if (_isSearching) return _closeSearch();
    if (_unplaced != null) return setState(() => _unplaced = null);
    if (_isDirectory) {
      // Рядом со списком сначала закрывается то, что открыто на карте
      if (!_isWide || !_nav.back()) _setMode(isDirectory: false);
      return;
    }
    if (_nav.stage == MapStage.room && _lastRoom != null && !_isAtEntry && _nav.space?.roomId == _lastRoom) {
      _nav.selectSpace(null);
      return _setMode(isDirectory: true);
    }
    // С маршрута к кабинету урока — к его карточке, с неё — к уроку
    if (widget.startsRoute && _leadsToEntry && !_canLeave && _nav.picking == null && _nav.stage != MapStage.navigation) return _nav.finish();
    if (_canLeave || !_nav.back()) Navigator.of(context).maybePop();
  }

  /// План открытого этажа и состояние его загрузки.
  AsyncValue<FloorPlan>? _watchFloor() {
    final building = _nav.building;
    final provider = building == null ? null : floorPlanProvider((building: building, level: _nav.level));
    final floor = provider == null ? null : ref.watch(provider);
    if (provider != null) {
      // На панели корпуса сбой виден сам, а карточка кабинета и маршрут её закрывают
      ref.listen(provider, (_, next) {
        if (next.hasError && !next.isLoading && (_nav.space != null || _nav.isRouting)) _say('campusPlanError', onRetry: () => ref.invalidate(provider));
      });
    }
    if (building == null || floor!.hasError || _plan?.building != building.code) _plan = null;
    if (floor?.valueOrNull case final plan?) _plan = plan;
    return floor;
  }

  IndoorView? _watchApproach() {
    final building = _approached;
    if (building == null || _nav.building != null) return null;
    return (building: building, plan: ref.watch(floorPlanProvider((building: building, level: _nav.levelOf(building)))).valueOrNull, selectedKey: null);
  }

  /// Карточка нынешней стадии и её ключ: по нему видно, что карточка сменилась.
  (Object, Widget)? _cardOf(AsyncValue<FloorPlan>? floor, {required bool canSwipe}) {
    final space = _nav.space, building = _nav.building;
    final room = _unplaced ?? (space == null ? null : RoomInfo.ofSpace(space, _nav.catalog));
    if (_nav.isRouting) {
      final graph = _graph?.read(), hasFailed = graph is AsyncError && !graph!.isLoading;
      return ('route', RoutePanel(nav: _nav, onPick: _pick, onClose: _closeRoute, isLoading: graph?.isLoading ?? false, onRetry: hasFailed ? () => ref.invalidate(routeGraphProvider) : null));
    }
    if (room != null) {
      return (
        room.id,
        RoomCard(
          catalog: _nav.catalog,
          room: room,
          canSwipe: canSwipe,
          isScheduleOpen: _isScheduleOpen,
          onSchedule: () => setState(() => _isScheduleOpen = !_isScheduleOpen),
          onRoute: () => _planRoute(RouteField.to, SpacePoint(room.space!)),
          onRouteFrom: () => _planRoute(RouteField.from, SpacePoint(room.space!)),
          onShow: () => _view.currentState?.refocus(),
          onClose: () => _unplaced == null ? _nav.selectSpace(null) : setState(() => _unplaced = null),
        ),
      );
    }
    if (building != null) {
      final hasFailed = floor != null && floor.hasError && !floor.isLoading;
      // Рядом со справочником панель корпуса закрывала бы список
      if (_isDirectory && !hasFailed) return null;
      return (
        building.code,
        IndoorBar(
          building: building,
          level: _nav.level,
          onLeave: _nav.leaveBuilding,
          onRetry: hasFailed ? () => ref.invalidate(floorPlanProvider((building: building, level: _nav.level))) : null,
        ),
      );
    }
    if (_nav.place case final place?) {
      return (
        place.id,
        PlaceCard(
          catalog: _nav.catalog,
          place: place,
          canSwipe: canSwipe,
          onRoute: () => _planRoute(RouteField.to, PlacePoint(place)),
          onRouteFrom: () => _planRoute(RouteField.from, PlacePoint(place)),
          onClose: () => _nav.selectObject(null),
        ),
      );
    }
    final object = _nav.objectId == null ? null : widget.map.objectById(_nav.objectId!);
    if (object == null) return null;
    final parent = object.parentId;
    final inside = _nav.catalog.buildingOfObject(object.id) ?? (parent == null ? null : _nav.catalog.buildingOfObject(parent));
    return (
      object.id,
      CampusObjectCard(
        map: widget.map,
        object: object,
        onSelect: _select,
        onClose: () => _select(null),
        onEnter: inside == null ? null : () => _nav.enter(inside),
        onRoute: inside == null ? null : () => _planRoute(RouteField.to, BuildingPoint(inside)),
        canSwipe: canSwipe,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final media = MediaQuery.of(context);
    final size = media.size, safe = media.viewPadding; // не padding: он обнуляется, пока открыта клавиатура
    final isWide = size.width >= 840;
    final isCalm = media.disableAnimations;
    final top = safe.top + _margin, bottom = safe.bottom + _margin;
    // День расписания общий для всех кабинетов, пока открыт экран
    ref.watch(roomDayProvider);
    ref.listen(roomQueryProvider, (_, next) {
      if (next != _roomQuery.text) _roomQuery.text = next;
    });
    // При крупном шрифте поле поиска выше обычного
    final header = top + math.max(52, _measured.isEmpty ? 0 : _measured.first.height);
    final building = _nav.building, route = _nav.route;
    final floor = _watchFloor(), approach = _watchApproach();
    final card = _cardOf(floor, canSwipe: !isWide);
    if (card?.$1 != _cardId) {
      _cardId = card?.$1;
      _card = GlobalKey();
    }
    final isListOnly = _isDirectory && !isWide, isListBeside = _isDirectory && isWide;
    final hasModes = !_isSearching && !_nav.isRouting && (card == null || isWide || isListOnly);
    if (card == null && hasModes || _homeHeader == 0) _homeHeader = header;
    final cardLimit = isWide ? size.height - header - bottom - 24 : size.height * (_isScheduleOpen ? .68 : (_nav.isRouting || media.textScaler.scale(1) > 1.3 ? .5 : .42));
    final panelArea = Rect.fromLTRB(_margin, header + 12, _margin + _panelWidth, size.height - bottom);
    final showLabels = ref.watch(campusLabelsProvider);
    final isCompact = card != null && !isWide;
    // На телефоне с открытой карточкой остаётся только возврат к общему виду — над карточкой, под большим пальцем
    final controlsBottom = isCompact ? bottom + _cardHeight + 8 : bottom;
    final controls = Size(_MapControls.width, _MapControls.heightOf(isCompact: isCompact));
    final controlsArea = Rect.fromLTWH(size.width - _margin - controls.width, size.height - controlsBottom - controls.height, controls.width, controls.height);
    // Переключатель этажей над кнопками; если этажей больше, чем места, он прокручивается
    final floorsBottom = controlsBottom + controls.height + 8;
    final floorsHeight = building == null ? 0.0 : math.min(FloorSwitcher.heightOf(building), math.max(50.0, size.height - header - 8 - floorsBottom));
    final floorsSide = building == null ? 0.0 : FloorSwitcher.width;
    final cardArea = isWide
        ? Rect.fromLTWH(_margin, header + 12, _panelWidth, _cardHeight)
        : Rect.fromLTWH(_margin, size.height - bottom - _cardHeight, size.width - 2 * _margin, _cardHeight);
    WidgetsBinding.instance.addPostFrameCallback(_measure);
    final duration = isCalm ? Duration.zero : const Duration(milliseconds: 320);

    return PopScope(
      canPop: _canLeave,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _back();
      },
      child: Stack(children: [
        // Под справочником карта не рисуется, но помнит место
        Positioned.fill(
          child: Offstage(offstage: isListOnly, child: Semantics(
            label: loc.translate('campusMapSemantics'),
            image: true,
            child: CampusMapView(
              key: _view,
              map: widget.map,
              selectedId: _nav.objectId,
              onSelect: _select,
              indoor: building == null ? null : (building: building, plan: _plan, selectedKey: _nav.space?.key),
              route: route == null ? null : (
                      route: route,
                      step: _nav.isWholeRoute ? null : _nav.stepIndex,
                      covered: {
                        if (_nav.from case SpacePoint(:final space) when _nav.stepIndex == 0) space.key,
                        if (_nav.to case SpacePoint(:final space) when _nav.stepIndex == route.steps.length - 1) space.key,
                      },
                      goal: switch (_nav.to) { SpacePoint(:final space) => space.number, _ => null },
                    ),
              onSelectSpace: _onTapSpace,
              // Построенный маршрут сам решает, что показать; под справочником карта стоит
              places: _nav.catalog.places,
              selectedPlaceId: _nav.place?.id,
              onSelectPlace: _selectPlace,
              buildings: (route == null || _nav.picking != null) && !isListOnly ? _nav.catalog.buildings : const [],
              approach: approach,
              onApproach: (building) => setState(() => _approached = building),
              onEnter: (building) {
                HapticFeedback.selectionClick();
                _nav.enterByZoom(building);
              },
              onLeave: () {
                _approached = null;
                _nav.leaveByZoom();
              },
              homePadding: EdgeInsets.fromLTRB(isListBeside ? _panelWidth + _margin * 2 : 12, _homeHeader + 28, 12, bottom + 34),
              focusPadding: isWide
                  ? EdgeInsets.only(left: _panelWidth + _margin, top: header * .5, right: floorsSide)
                  : EdgeInsets.only(top: header, bottom: bottom + _cardHeight, right: floorsSide),
              obstacles: [..._measured, controlsArea, if (isListBeside) panelArea else if (card != null && _cardHeight > 0) cardArea],
              // На телефоне список результатов ложится поверх карты и разрезал бы подписи
              showLabels: showLabels && (isWide || !_isSearching),
            ),
          )),
        ),

        if (!isListOnly) Positioned(
          right: _margin,
          bottom: controlsBottom,
          child: _MapControls(
            isCompact: isCompact,
            showLabels: showLabels,
            onLabels: () => ref.read(campusLabelsProvider.notifier).state = !showLabels,
            onZoomIn: () => _view.currentState?.zoomBy(1.7),
            onZoomOut: () => _view.currentState?.zoomBy(1 / 1.7),
            onOverview: _overview,
          ),
        ),

        if (building != null && !isListOnly)
          Positioned(
            right: _margin,
            bottom: floorsBottom,
            height: floorsHeight,
            child: FloorSwitcher(
              building: building,
              level: _nav.level,
              onSelect: _nav.setLevel,
              isLoading: floor?.isLoading ?? false,
              marked: {
                if (route != null)
                  for (final s in route.steps)
                    if (s.floor case final f? when f.building == building.code) f.level,
              },
            ),
          ),

        if (building == null && !_isDirectory && (card == null || isWide))
          Positioned(
            left: _margin,
            bottom: bottom,
            right: _margin + 60,
            child: Align(
              alignment: Alignment.bottomLeft,
              child: Column(key: _notice, mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                if (_nav.stage == MapStage.overview && _nav.catalog.places.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: CampusAction(label: loc.translate('roomRoute'), icon: LucideIcons.navigation, onPressed: _nav.plan, isMain: true),
                  ),
                _Notice(loc.translate('campusMapNotice')),
              ]),
            ),
          ),

        if (_isDirectory)
          Positioned.fromRect(
            key: const ValueKey('rooms'),
            rect: isWide ? panelArea : Offset.zero & size,
            // Под карточкой список остаётся на своём месте
            child: Offstage(
              offstage: isWide && card != null,
              child: Material(
                type: isWide ? MaterialType.transparency : MaterialType.canvas,
                child: Container(
                  clipBehavior: isWide ? Clip.antiAlias : Clip.none,
                  decoration: isWide ? campusSurface(context) : null,
                  padding: EdgeInsets.only(top: isWide ? 8 : header + 12),
                  child: RoomDirectoryView(
                    map: widget.map,
                    catalog: _nav.catalog,
                    onOpen: _openRoom,
                    onShow: isWide ? null : _showOnMap,
                    selectedId: _lastRoom,
                    bottomPadding: isWide ? 0 : safe.bottom,
                  ),
                ),
              ),
            ),
          ),

        // Ключ: соседи по Stack появляются и исчезают, а анимация карточки должна это пережить
        Positioned(
          key: const ValueKey('card'),
          left: _margin,
          right: isWide ? null : _margin,
          width: isWide ? _panelWidth : null,
          top: isWide ? header + 12 : null,
          bottom: isWide ? null : bottom,
          child: AnimatedSwitcher(
            duration: duration,
            reverseDuration: isCalm ? Duration.zero : const Duration(milliseconds: 180),
            switchInCurve: Curves.easeOutCubic,
            switchOutCurve: Curves.easeIn,
            layoutBuilder: (current, previous) => Stack(
              alignment: isWide ? Alignment.topCenter : Alignment.bottomCenter,
              children: [
                // Уходящая карточка не растягивает новую, не реагирует и не пропускает нажатия на карту под собой
                for (final child in previous) Positioned(left: 0, right: 0, top: isWide ? 0 : null, bottom: isWide ? null : 0, child: AbsorbPointer(child: ExcludeSemantics(child: child))),
                if (current != null) current,
              ],
            ),
            transitionBuilder: (child, animation) => FadeTransition(
              opacity: animation,
              child: SlideTransition(position: Tween(begin: Offset(isWide ? -.08 : 0, isWide ? 0 : .25), end: Offset.zero).animate(animation), child: child),
            ),
            child: card == null || isListOnly
                ? const SizedBox(width: double.infinity)
                : ConstrainedBox(
                    key: ValueKey(card.$1),
                    constraints: BoxConstraints(maxHeight: math.max(160, cardLimit)),
                    // Расписание догружается внутри карточки, и она растёт без перестройки экрана
                    child: NotificationListener<SizeChangedLayoutNotification>(
                      onNotification: (_) {
                        WidgetsBinding.instance.addPostFrameCallback(_measure);
                        return true;
                      },
                      child: SizeChangedLayoutNotifier(
                        child: SizedBox(key: _card, width: double.infinity, child: card.$2),
                      ),
                    ),
                  ),
          ),
        ),

        Positioned(
          left: _margin,
          right: isWide ? null : _margin,
          width: isWide ? _panelWidth : null,
          top: top,
          child: Column(key: _header, mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            CampusSearchField(
              key: ValueKey(_isDirectory),
              controller: _isDirectory ? _roomQuery : _query,
              focusNode: _isDirectory ? _roomFocus : _searchFocus,
              isOpen: _isDirectory ? ref.watch(roomQueryProvider).isNotEmpty : _isSearching,
              hint: _isDirectory ? loc.translate('roomsSearch') : (_nav.picking == null ? null : loc.translate('campusRoutePickTitle')),
              onBack: _back,
              onSubmit: _isDirectory ? _roomFocus.unfocus : _submitSearch,
              onTap: _isDirectory ? null : _openSearch,
              onClear: () => _isDirectory ? _roomQuery.clear() : (_query.text.isEmpty ? _closeSearch() : _query.clear()),
            ),
            if (hasModes) ...[const SizedBox(height: 8), _ModeSwitch(isDirectory: _isDirectory, onChanged: (v) => _setMode(isDirectory: v))],
          ]),
        ),
        if (_isSearching)
          Positioned(
            left: _margin,
            right: isWide ? null : _margin,
            width: isWide ? _panelWidth : null,
            top: header + 8,
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: math.max(120, size.height - header - 20 - math.max(media.viewInsets.bottom, bottom))),
              child: CampusSearchResults(
                map: widget.map,
                catalog: _nav.catalog,
                query: _query.text,
                onSelect: _select,
                onSelectSpace: _selectSpace,
                onSelectPlace: _selectPlace,
                isPicking: _nav.picking != null,
                onRetry: ref.watch(indoorCatalogProvider) is AsyncError ? () => ref.invalidate(indoorCatalogProvider) : null,
              ),
            ),
          ),
      ]),
    );
  }
}

/// «Карта | Аудитории».
class _ModeSwitch extends StatelessWidget {
  const _ModeSwitch({required this.isDirectory, required this.onChanged});

  final bool isDirectory;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final palette = CampusPalette.of(Theme.of(context).brightness), onSurface = Theme.of(context).colorScheme.onSurface;
    Widget option(String key, IconData icon, bool value) {
      final isSelected = value == isDirectory, color = isSelected ? palette.onAccent : onSurface;
      return Expanded(
        child: Semantics(
          button: true,
          selected: isSelected,
          inMutuallyExclusiveGroup: true,
          child: Material(
            color: isSelected ? palette.accent : Colors.transparent,
            borderRadius: BorderRadius.circular(12),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => onChanged(value),
              child: Container(
                constraints: const BoxConstraints(minHeight: 48),
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Icon(icon, size: 16, color: color),
                  const SizedBox(width: 8),
                  Flexible(child: Text(loc.translate(key), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: color))),
                ]),
              ),
            ),
          ),
        ),
      );
    }

    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.6,
      child: Semantics(
        container: true,
        label: loc.translate('campusMode'),
        child: Container(
          padding: const EdgeInsets.all(3),
          decoration: campusSurface(context, radius: 16),
          child: Row(children: [option('campusModeMap', LucideIcons.map, false), option('campusModeRooms', LucideIcons.doorOpen, true)]),
        ),
      ),
    );
  }
}

class _MapControls extends StatelessWidget {
  const _MapControls({
    required this.isCompact,
    required this.showLabels,
    required this.onLabels,
    required this.onZoomIn,
    required this.onZoomOut,
    required this.onOverview,
  });

  /// Только общий вид.
  final bool isCompact;
  final bool showLabels;
  final VoidCallback onLabels;
  final VoidCallback onZoomIn;
  final VoidCallback onZoomOut;
  final VoidCallback onOverview;

  static const double _button = 48;
  static const double width = _button + 2;
  static double heightOf({required bool isCompact}) => _button * (isCompact ? 1 : 4) + 2;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final color = Theme.of(context).colorScheme.onSurface;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    Widget button(String key, IconData icon, VoidCallback onPressed) => SizedBox.square(
          dimension: _button,
          child: IconButton(tooltip: loc.translate(key), onPressed: onPressed, icon: Icon(icon, size: 20, color: color)),
        );
    return Material(
      type: MaterialType.transparency,
      child: Container(
        decoration: campusSurface(context, radius: 18),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (!isCompact) ...[
            // Включённое состояние — подложка: красный на карте значит «выбрано»
            Stack(alignment: Alignment.center, children: [
              if (showLabels)
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: isDark ? AppColors.darkSurfaceContainerHighest : AppColors.surfaceContainerHighest,
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
              button(showLabels ? 'campusMapHideLabels' : 'campusMapShowLabels', LucideIcons.tag, onLabels),
            ]),
            button('campusMapZoomIn', LucideIcons.plus, onZoomIn),
            button('campusMapZoomOut', LucideIcons.minus, onZoomOut),
          ],
          button('campusMapOverview', LucideIcons.maximize, onOverview),
        ]),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final palette = CampusPalette.of(Theme.of(context).brightness);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(color: palette.labelSurface, borderRadius: BorderRadius.circular(10)),
      child: Text(text, textWidthBasis: TextWidthBasis.longestLine, style: TextStyle(fontSize: 11, color: palette.labelText)),
    );
  }
}
