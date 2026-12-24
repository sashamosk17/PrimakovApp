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
import '../domain/campus_map.dart';
import '../domain/campus_search.dart';
import '../rendering/campus_palette.dart';
import 'campus_map_view.dart';
import 'campus_object_card.dart';
import 'campus_search.dart';

/// Показывать ли подписи: выбор живёт до закрытия приложения.
final campusLabelsProvider = StateProvider<bool>((_) => true);

/// Карта территории гимназии: карта во весь экран, поиск сверху, карточка объекта снизу.
class CampusMapScreen extends ConsumerWidget {
  const CampusMapScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = CampusPalette.of(Theme.of(context).brightness);
    final loc = AppLocalizations.of(context);
    return Scaffold(
      backgroundColor: palette.terrain,
      resizeToAvoidBottomInset: false,
      body: ref.watch(campusMapProvider).when(
            data: (map) => _CampusMapBody(map: map),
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
  const _CampusMapBody({required this.map});

  final CampusMap map;

  @override
  ConsumerState<_CampusMapBody> createState() => _CampusMapBodyState();
}

class _CampusMapBodyState extends ConsumerState<_CampusMapBody> {
  static const double _margin = 12;
  static const double _panelWidth = 380;

  final GlobalKey<CampusMapViewState> _view = GlobalKey();

  /// Новый на каждый выбор: уходящая и новая карточки какое-то время в дереве вместе.
  GlobalKey _card = GlobalKey();
  final GlobalKey _header = GlobalKey();
  final GlobalKey _notice = GlobalKey();

  /// Места под шапкой и подписью об источнике: их высота зависит от размера шрифта.
  List<Rect> _measured = const [];
  final TextEditingController _query = TextEditingController();
  final FocusNode _searchFocus = FocusNode();
  String? _selectedId;
  double _cardHeight = 0;
  bool _isSearching = false;

  @override
  void initState() {
    super.initState();
    _query.addListener(() => setState(() {}));
    _searchFocus.addListener(() {
      if (_searchFocus.hasFocus) setState(() => _isSearching = true);
    });
  }

  @override
  void dispose() {
    _query.dispose();
    _searchFocus.dispose();
    super.dispose();
  }

  void _select(String? id) {
    final isFromSearch = _isSearching;
    if (isFromSearch) _closeSearch();
    if (id == _selectedId) {
      if (isFromSearch && id != null) _view.currentState?.focusOn(id);
      return;
    }
    if (id != null) HapticFeedback.selectionClick();
    setState(() {
      _selectedId = id;
      _card = GlobalKey();
    });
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

  /// Закрыть карточку: карта сама вернётся туда, где была до выбора.
  void _close() => _select(null);

  void _overview() {
    // Сначала общий вид: он забывает прежнее место, и снятие выбора камеру уже не тронет
    _view.currentState?.showAll();
    _select(null);
  }

  void _submitSearch() {
    final hits = searchCampus(widget.map, _query.text);
    if (_query.text.trim().isEmpty || hits.isEmpty) return;
    _select(hits.first.object.id);
  }

  void _closeSearch() {
    _query.clear();
    _searchFocus.unfocus();
    setState(() => _isSearching = false);
  }

  void _back() {
    if (_isSearching) return _closeSearch();
    if (_selectedId != null) return _close();
    Navigator.of(context).maybePop();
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
    final selected = _selectedId == null ? null : widget.map.objectById(_selectedId!);
    final cardLimit = isWide ? size.height - header - bottom - 24 : (size.height * .42);
    final showLabels = ref.watch(campusLabelsProvider);
    final isCompact = selected != null && !isWide;
    // На телефоне с открытой карточкой остаётся только возврат к общему виду — над карточкой, под большим пальцем
    final controlsBottom = isCompact ? bottom + _cardHeight + 8 : bottom;
    final controls = Size(_MapControls.width, _MapControls.heightOf(isCompact: isCompact));
    final controlsArea = Rect.fromLTWH(size.width - _margin - controls.width, size.height - controlsBottom - controls.height, controls.width, controls.height);
    final cardArea = isWide
        ? Rect.fromLTWH(_margin, header + 12, _panelWidth, _cardHeight)
        : Rect.fromLTWH(_margin, size.height - bottom - _cardHeight, size.width - 2 * _margin, _cardHeight);
    WidgetsBinding.instance.addPostFrameCallback(_measure);
    final duration = isCalm ? Duration.zero : const Duration(milliseconds: 320);

    return PopScope(
      canPop: !_isSearching && _selectedId == null,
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
              selectedId: _selectedId,
              onSelect: _select,
              homePadding: EdgeInsets.fromLTRB(12, header + 28, 12, bottom + 34),
              focusPadding: isWide
                  ? EdgeInsets.only(left: _panelWidth + _margin, top: header * .5)
                  : EdgeInsets.only(top: header, bottom: bottom + _cardHeight),
              obstacles: [..._measured, controlsArea, if (selected != null && _cardHeight > 0) cardArea],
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

        if (selected == null || isWide)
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
            child: selected == null
                ? const SizedBox(width: double.infinity)
                : ConstrainedBox(
                    key: ValueKey(selected.id),
                    constraints: BoxConstraints(maxHeight: math.max(160, cardLimit)),
                    child: SizedBox(
                      key: _card,
                      width: double.infinity,
                      child: CampusObjectCard(map: widget.map, object: selected, onSelect: _select, onClose: _close, canSwipe: !isWide),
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
              child: CampusSearchResults(map: widget.map, query: _query.text, onSelect: _select),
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
