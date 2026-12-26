import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../config/app_localizations.dart';
import '../../providers/request_provider.dart';
import '../../providers/room_provider.dart';
import 'request_form.dart';
import 'request_list.dart';

/// «Заявки»: сначала форма, рядом — свои заявки с ответами.
class RequestsScreen extends ConsumerStatefulWidget {
  const RequestsScreen({super.key, this.openList = false});

  /// true — открыть сразу «Мои заявки».
  final bool openList;

  @override
  ConsumerState<RequestsScreen> createState() => _RequestsScreenState();
}

class _RequestsScreenState extends ConsumerState<RequestsScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 2, vsync: this, initialIndex: widget.openList ? 1 : 0);

  @override
  void initState() {
    super.initState();
    _tabs.addListener(_tabChanged);
    Future.microtask(() {
      if (!mounted) return;
      ref.read(roomProvider.notifier).fetchRooms();
      _refresh();
    });
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  void _tabChanged() {
    if (_tabs.index == 1) FocusManager.instance.primaryFocus?.unfocus();
    setState(() {});
  }

  Future<void> _refresh() {
    ref.invalidate(requestCommentsProvider);
    return ref.read(requestProvider.notifier).fetchUserRequests();
  }

  void _sent() {
    _tabs.animateTo(1);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(AppLocalizations.of(context).translate('reqSent'))),
    );
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final state = ref.watch(requestProvider);
    final active = state.requests.where((r) => r.isActive).length;
    final mine = loc.translate('reqTabMine');

    return Scaffold(
      appBar: AppBar(
        title: Text(loc.translate('tileRequests')),
        actions: [
          if (_tabs.index == 1)
            IconButton(
              tooltip: loc.translate('reqRefresh'),
              icon: const Icon(LucideIcons.refreshCw, size: 20),
              onPressed: state.isLoading ? null : _refresh,
            ),
        ],
        bottom: TabBar(
          controller: _tabs,
          indicatorColor: colors.primary,
          indicatorSize: TabBarIndicatorSize.tab,
          labelColor: colors.primary,
          unselectedLabelColor: colors.onSurface,
          labelPadding: const EdgeInsets.symmetric(horizontal: 8),
          labelStyle: const TextStyle(fontFamily: 'Manrope', fontSize: 14, fontWeight: FontWeight.w700),
          tabs: [
            Tab(text: loc.translate('reqTabNew')),
            Tab(text: active == 0 ? mine : '$mine · $active'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          RequestForm(onSent: _sent),
          RequestList(onRefresh: _refresh, onCreate: () => _tabs.animateTo(0)),
        ],
      ),
    );
  }
}
