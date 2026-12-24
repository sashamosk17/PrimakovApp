import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_localizations.dart';
import '../../../screens/rooms_list_screen.dart';
import '../data/campus_map_repository.dart';
import '../domain/campus_map.dart';
import '../rendering/campus_palette.dart';
import 'campus_map_view.dart';
import 'campus_object_card.dart';
import 'campus_search.dart';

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

class _CampusMapBody extends StatefulWidget {
  const _CampusMapBody({required this.map});

  final CampusMap map;

  @override
  State<_CampusMapBody> createState() => _CampusMapBodyState();
}

class _CampusMapBodyState extends State<_CampusMapBody> {
  static const double _margin = 12;
  static const double _panelWidth = 380;

  final GlobalKey<CampusMapViewState> _view = GlobalKey();

  /// Новый на каждый выбор: уходящая и новая карточки какое-то время в дереве вместе.
  GlobalKey _card = GlobalKey();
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
    if (_isSearching) _closeSearch();
    if (id == _selectedId) return;
    if (id != null) HapticFeedback.selectionClick();
    setState(() {
      _selectedId = id;
      _card = GlobalKey();
    });
    // Высота карточки известна только после раскладки: по ней карта решает, где свободное место
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final height = _card.currentContext?.size?.height ?? 0;
      if (mounted && height != _cardHeight) setState(() => _cardHeight = height);
    });
  }

  void _overview() {
    _select(null);
    _view.currentState?.showAll();
  }

  void _closeSearch() {
    _query.clear();
    _searchFocus.unfocus();
    setState(() => _isSearching = false);
  }

  void _back() {
    if (_isSearching) return _closeSearch();
    if (_selectedId != null) return _overview();
    Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final media = MediaQuery.of(context);
    final size = media.size, safe = media.padding;
    final isWide = size.width >= 840;
    final isCalm = media.disableAnimations;
    final top = safe.top + _margin, bottom = safe.bottom + _margin;
    final header = top + 52;
    final selected = _selectedId == null ? null : widget.map.objectById(_selectedId!);
    final cardLimit = isWide ? size.height - header - bottom - 24 : (size.height * .42);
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
            ),
          ),
        ),

        // На телефоне место у карточки: масштаб остаётся жестами, общий вид — закрытием карточки
        Positioned(
          right: _margin,
          bottom: bottom,
          child: AnimatedSwitcher(
            duration: duration,
            child: selected != null && !isWide
                ? const SizedBox.shrink()
                : _MapControls(
                    onZoomIn: () => _view.currentState?.zoomBy(1.7),
                    onZoomOut: () => _view.currentState?.zoomBy(1 / 1.7),
                    onOverview: _overview,
                  ),
          ),
        ),

        if (selected == null || isWide)
          Positioned(
            left: _margin,
            bottom: bottom,
            right: _margin + 60,
            child: Align(alignment: Alignment.bottomLeft, child: _Notice(loc.translate('campusMapNotice'))),
          ),

        Positioned(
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
                // Уходящая карточка не должна перехватывать нажатия и растягивать новую
                for (final child in previous) Positioned(left: 0, right: 0, top: isWide ? 0 : null, bottom: isWide ? null : 0, child: IgnorePointer(child: ExcludeSemantics(child: child))),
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
                      child: CampusObjectCard(map: widget.map, object: selected, onSelect: _select, onClose: _overview),
                    ),
                  ),
          ),
        ),

        Positioned(
          left: _margin,
          right: isWide ? null : _margin,
          width: isWide ? _panelWidth + 60 : null,
          top: top,
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: CampusSearchField(
                controller: _query,
                focusNode: _searchFocus,
                isOpen: _isSearching,
                onBack: _back,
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
  const _MapControls({required this.onZoomIn, required this.onZoomOut, required this.onOverview});

  final VoidCallback onZoomIn;
  final VoidCallback onZoomOut;
  final VoidCallback onOverview;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final color = Theme.of(context).colorScheme.onSurface;
    Widget button(String key, IconData icon, VoidCallback onPressed) => SizedBox.square(
          dimension: 48,
          child: IconButton(tooltip: loc.translate(key), onPressed: onPressed, icon: Icon(icon, size: 20, color: color)),
        );
    return Material(
      type: MaterialType.transparency,
      child: Container(
        decoration: campusSurface(context, radius: 18),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          button('campusMapZoomIn', LucideIcons.plus, onZoomIn),
          button('campusMapZoomOut', LucideIcons.minus, onZoomOut),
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
      child: Text(text, style: TextStyle(fontSize: 12, color: palette.labelText)),
    );
  }
}
