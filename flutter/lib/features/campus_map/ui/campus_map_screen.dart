import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../../../screens/rooms_list_screen.dart';
import '../data/campus_map_repository.dart';
import '../data/indoor_repository.dart';
import '../domain/campus_map.dart';
import '../domain/indoor.dart';
import '../domain/routing.dart';
import '../rendering/campus_palette.dart';
import '../state/campus_navigation.dart';
import 'campus_map_view.dart';
import 'campus_object_card.dart';
import 'campus_search.dart';
import 'campus_sheet.dart';
import 'indoor_cards.dart';
import 'route_panel.dart';

/// Показывать ли подписи: выбор живёт до закрытия приложения.
final campusLabelsProvider = StateProvider<bool>((_) => true);

/// Карта территории гимназии: карта во весь экран, поиск сверху, карточка объекта снизу.
class CampusMapScreen extends ConsumerWidget {
  const CampusMapScreen({super.key, this.roomId});

  /// Кабинет, который надо сразу показать: из расписания или списка кабинетов.
  final String? roomId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = CampusPalette.of(Theme.of(context).brightness);
    final loc = AppLocalizations.of(context);
    return Scaffold(
      backgroundColor: palette.terrain,
      resizeToAvoidBottomInset: false,
      body: ref.watch(campusMapProvider).when(
            data: (map) => _CampusMapBody(map: map, roomId: roomId),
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
  const _CampusMapBody({required this.map, this.roomId});

  final CampusMap map;
  final String? roomId;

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

  @override
  void initState() {
    super.initState();
    _query.addListener(() => setState(() {}));
    _searchFocus.addListener(() {
      if (_searchFocus.hasFocus) setState(() => _isSearching = true);
    });
    _nav.addListener(_onNavigation);
    ref.listenManual(indoorCatalogProvider, _onCatalog, fireImmediately: true);
  }

  void _onNavigation() {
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
    final room = _awaitedRoom;
    if (room == null) return;
    if (next.hasError) return _say('campusRoomsOffline', onRetry: () => ref.invalidate(indoorCatalogProvider));
    _awaitedRoom = null;
    final space = _nav.catalog.spaceOfRoom(room);
    space == null ? _say('campusRoomMissing') : _nav.selectSpace(space);
  }

  void _say(String key, {VoidCallback? onRetry}) => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        final loc = AppLocalizations.of(context);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(loc.translate(key)),
          action: onRetry == null ? null : SnackBarAction(label: loc.translate('retry'), onPressed: onRetry),
        ));
      });

  @override
  void dispose() {
    _nav.dispose();
    _query.dispose();
    _searchFocus.dispose();
    super.dispose();
  }

  void _select(String? id) {
    final isFromSearch = _isSearching;
    if (isFromSearch) _closeSearch();
    // Случайное нажатие на территорию не должно обрывать маршрут, а поиск — осознанный выбор
    if (_nav.isRouting) {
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
    _nav.selectSpace(space);
  }

  void _onTapSpace(String? key) {
    final building = _nav.building;
    if (building == null) return;
    _selectSpace(key == null ? null : _nav.catalog.space((building: building.code, key: key)));
  }

  void _pick(RouteField field) {
    _nav.pick(field);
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
    switch (searchPlaces(widget.map, _nav.catalog, _query.text, onlySpaces: _nav.picking != null).firstOrNull) {
      case ObjectPlace(:final hit):
        _select(hit.object.id);
      case SpacePlace(:final space):
        _selectSpace(space);
      case null:
        return;
    }
  }

  void _closeSearch() {
    _query.clear();
    _searchFocus.unfocus();
    setState(() => _isSearching = false);
  }

  /// Открыли ради одного кабинета и ничего больше не трогали: «назад» возвращает туда, откуда пришли.
  bool get _isAtEntry => widget.roomId != null && _nav.stage == MapStage.room && _nav.space?.roomId == widget.roomId;

  bool get _canLeave => !_isSearching && (_nav.stage == MapStage.overview || _isAtEntry);

  void _back() {
    if (_isSearching) return _closeSearch();
    if (_canLeave || !_nav.back()) Navigator.of(context).maybePop();
  }

  /// План открытого этажа и состояние его загрузки.
  AsyncValue<FloorPlan>? _watchFloor() {
    final building = _nav.building;
    final floor = building == null ? null : ref.watch(floorPlanProvider((building: building, level: _nav.level)));
    if (building == null || floor!.hasError || _plan?.building != building.code) _plan = null;
    if (floor?.valueOrNull case final plan?) _plan = plan;
    return floor;
  }

  /// Карточка нынешней стадии и её ключ: по нему видно, что карточка сменилась.
  (Object, Widget)? _cardOf(AsyncValue<FloorPlan>? floor, {required bool canSwipe}) {
    final space = _nav.space, building = _nav.building;
    if (_nav.isRouting) {
      final graph = _graph?.read(), hasFailed = graph is AsyncError && !graph!.isLoading;
      return ('route', RoutePanel(nav: _nav, onPick: _pick, onClose: _nav.closeRoute, isLoading: graph?.isLoading ?? false, onRetry: hasFailed ? () => ref.invalidate(routeGraphProvider) : null));
    }
    if (space != null) {
      return (
        space.id,
        IndoorSpaceCard(
          catalog: _nav.catalog,
          space: space,
          canSwipe: canSwipe,
          onFrom: () => _nav.setStop(RouteField.from, space),
          onTo: () => _nav.setStop(RouteField.to, space),
          onShow: () => _view.currentState?.refocus(),
          onClose: () => _nav.selectSpace(null),
        ),
      );
    }
    if (building != null) {
      final hasFailed = floor != null && floor.hasError && !floor.isLoading;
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
    // При крупном шрифте поле поиска выше обычного
    final header = top + math.max(52, _measured.isEmpty ? 0 : _measured.first.height);
    final building = _nav.building, route = _nav.route;
    final floor = _watchFloor();
    final card = _cardOf(floor, canSwipe: !isWide);
    if (card?.$1 != _cardId) {
      _cardId = card?.$1;
      _card = GlobalKey();
    }
    final cardLimit = isWide ? size.height - header - bottom - 24 : size.height * (_nav.isRouting || media.textScaler.scale(1) > 1.3 ? .5 : .42);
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
        Positioned.fill(
          child: Semantics(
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
                      step: _nav.stepIndex,
                      covered: {
                        if (_nav.stepIndex == 0) _nav.from!.key,
                        if (_nav.stepIndex == route.steps.length - 1) _nav.to!.key,
                      },
                      goal: _nav.to!.number,
                    ),
              onSelectSpace: _onTapSpace,
              homePadding: EdgeInsets.fromLTRB(12, header + 28, 12, bottom + 34),
              focusPadding: isWide
                  ? EdgeInsets.only(left: _panelWidth + _margin, top: header * .5, right: floorsSide)
                  : EdgeInsets.only(top: header, bottom: bottom + _cardHeight, right: floorsSide),
              obstacles: [..._measured, controlsArea, if (card != null && _cardHeight > 0) cardArea],
              // На телефоне список результатов ложится поверх карты и разрезал бы подписи
              showLabels: showLabels && (isWide || !_isSearching),
            ),
          ),
        ),

        Positioned(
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

        if (building != null)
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

        if (building == null && (card == null || isWide))
          Positioned(
            left: _margin,
            bottom: bottom,
            right: _margin + 60,
            child: Align(alignment: Alignment.bottomLeft, child: _Notice(key: _notice, loc.translate('campusMapNotice'))),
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
            child: card == null
                ? const SizedBox(width: double.infinity)
                : ConstrainedBox(
                    key: ValueKey(card.$1),
                    constraints: BoxConstraints(maxHeight: math.max(160, cardLimit)),
                    child: SizedBox(
                      key: _card,
                      width: double.infinity,
                      child: card.$2,
                    ),
                  ),
          ),
        ),

        Positioned(
          left: _margin,
          right: isWide ? null : _margin,
          width: isWide ? _panelWidth + 60 : null,
          top: top,
          child: Row(key: _header, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: CampusSearchField(
                controller: _query,
                focusNode: _searchFocus,
                isOpen: _isSearching,
                hint: _nav.picking == null ? null : loc.translate('campusRoutePickTitle'),
                onBack: _back,
                onSubmit: _submitSearch,
                onClear: () => _query.text.isEmpty ? _closeSearch() : _query.clear(),
              ),
            ),
            const SizedBox(width: 8),
            _RoundButton(
              tooltip: loc.translate('campusMapRooms'),
              icon: LucideIcons.list,
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const RoomsListScreen())),
            ),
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
                onlySpaces: _nav.picking != null,
                onRetry: ref.watch(indoorCatalogProvider) is AsyncError ? () => ref.invalidate(indoorCatalogProvider) : null,
              ),
            ),
          ),
      ]),
    );
  }
}

class _RoundButton extends StatelessWidget {
  const _RoundButton({required this.tooltip, required this.icon, required this.onPressed});

  final String tooltip;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => Material(
        type: MaterialType.transparency,
        child: Container(
          width: 52,
          height: 52,
          decoration: campusSurface(context, radius: 18),
          child: IconButton(tooltip: tooltip, onPressed: onPressed, icon: Icon(icon, size: 20, color: Theme.of(context).colorScheme.onSurface)),
        ),
      );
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
  const _Notice(this.text, {super.key});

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
