import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../config/app_localizations.dart';
import '../../config/app_spacing.dart';
import '../../config/ui_error.dart';
import '../../models/api_models.dart';
import '../../providers/request_provider.dart';
import '../../providers/room_provider.dart';
import 'request_style.dart';

enum _Filter {
  open('reqFilterOpen'),
  completed('reqFilterCompleted'),
  cancelled('reqFilterCancelled'),
  all('reqFilterAll');

  const _Filter(this.label);

  final String label;

  bool matches(SupportRequest request) => switch (this) {
        open => request.isActive,
        completed => request.status == RequestStatus.COMPLETED,
        cancelled => request.status == RequestStatus.CANCELLED,
        all => true,
      };
}

/// Свои заявки: по умолчанию только невыполненные, остальные — по фильтру.
class RequestList extends ConsumerStatefulWidget {
  const RequestList({super.key, required this.onRefresh, required this.onCreate});

  final Future<void> Function() onRefresh;
  final VoidCallback onCreate;

  @override
  ConsumerState<RequestList> createState() => _RequestListState();
}

class _RequestListState extends ConsumerState<RequestList> {
  _Filter _filter = _Filter.open;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final state = ref.watch(requestProvider);
    final rooms = {for (final room in ref.watch(roomProvider).rooms ?? const <Room>[]) room.id: room.number};
    final shown = state.requests.where(_filter.matches).toList();
    final active = shown.where((r) => r.isActive).toList();
    final closed = shown.where((r) => !r.isActive).toList();
    // Заголовки нужны, только когда открытые и закрытые идут вместе
    final rows = <Object>[
      if (_filter != _Filter.all) ...shown else ...[
        if (active.isNotEmpty) ...[loc.translate('reqActive'), ...active],
        if (closed.isNotEmpty) ...[loc.translate('reqClosed'), ...closed],
      ],
    ];
    final side = requestSidePadding(context);

    return SafeArea(
      top: false,
      child: Column(
        children: [
          if (state.isLoading) const LinearProgressIndicator(),
          if (state.error != null) _Retry(message: state.error, retry: widget.onRefresh),
          if (state.requests.isNotEmpty) _filters(side),
          Expanded(
            child: RefreshIndicator(
              onRefresh: widget.onRefresh,
              child: ListView.builder(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: EdgeInsets.fromLTRB(side, AppSpacing.sm, side, AppSpacing.lg),
                itemCount: rows.length + 1,
                itemBuilder: (context, index) {
                  if (index == rows.length) return _footer(state, nothingShown: shown.isEmpty);
                  final row = rows[index];
                  return row is SupportRequest
                      ? _RequestCard(row, room: rooms[row.roomId], key: ValueKey(row.id))
                      : _SectionTitle(row as String);
                },
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _filters(double side) => SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.fromLTRB(side, AppSpacing.sm, side, 0),
        child: Row(
          children: [
            for (final filter in _Filter.values)
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(AppLocalizations.of(context).translate(filter.label)),
                  selected: _filter == filter,
                  onSelected: (_) => setState(() => _filter = filter),
                ),
              ),
          ],
        ),
      );

  Widget _footer(RequestState state, {required bool nothingShown}) {
    final loc = AppLocalizations.of(context);
    if (state.requests.isEmpty) {
      return state.isLoading || state.error != null ? const SizedBox.shrink() : _Empty(onCreate: widget.onCreate);
    }
    return Column(
      children: [
        if (nothingShown)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 48),
            child: Text(loc.translate('reqFilterEmpty'), style: TextStyle(color: requestSecondary(context))),
          ),
        // Закрытые идут после открытых, поэтому могут быть на следующей странице
        if (state.hasMore)
          TextButton(
            onPressed: state.isLoading ? null : () => ref.read(requestProvider.notifier).fetchUserRequests(more: true),
            child: Text(loc.translate('reqMore')),
          ),
      ],
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 12, 4, 8),
        child: Text(
          text,
          style: TextStyle(
            fontFamily: 'Manrope',
            fontSize: 14,
            fontWeight: FontWeight.w700,
            color: requestSecondary(context),
          ),
        ),
      );
}

class _RequestCard extends StatefulWidget {
  const _RequestCard(this.request, {super.key, this.room});

  final SupportRequest request;

  /// Номер кабинета, если он известен.
  final String? room;

  @override
  State<_RequestCard> createState() => _RequestCardState();
}

class _RequestCardState extends State<_RequestCard> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final request = widget.request;
    final loc = AppLocalizations.of(context);
    final created = DateTime.tryParse(request.createdAt)?.toLocal();
    final language = Localizations.localeOf(context).languageCode;
    final category = [
      loc.translate('reqType${request.type.name}'),
      if (widget.room != null) loc.translate('reqRoomShort').replaceAll('{n}', widget.room!),
    ].join(' · ');
    final description = request.description.trim();
    final assignee = request.assigneeName?.trim() ?? '';
    final reply = request.notes?.trim() ?? '';
    final onSurface = Theme.of(context).colorScheme.onSurface;
    final secondary = TextStyle(fontFamily: 'Inter', fontSize: 12, color: requestSecondary(context));

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppSpacing.radiusTile)),
      child: ExpansionTile(
        shape: const Border(),
        collapsedShape: const Border(),
        tilePadding: const EdgeInsets.fromLTRB(14, 10, 12, 10),
        childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 16),
        expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
        onExpansionChanged: (open) => setState(() => _open = open),
        title: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 4,
          children: [
            _StatusPill(request.status),
            if (created != null)
              Text(DateFormat(language == 'en' ? 'MMM d' : 'd MMM', language).format(created), style: secondary),
          ],
        ),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                request.title,
                maxLines: _open ? null : 2,
                overflow: _open ? null : TextOverflow.ellipsis,
                style: TextStyle(fontFamily: 'Manrope', fontSize: 15, fontWeight: FontWeight.w700, color: onSurface),
              ),
              const SizedBox(height: 4),
              Text(category, style: secondary.copyWith(fontWeight: FontWeight.w600)),
              if (description.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  description,
                  maxLines: _open ? null : 2,
                  overflow: _open ? null : TextOverflow.ellipsis,
                  style: TextStyle(fontFamily: 'Inter', fontSize: 13, color: onSurface),
                ),
              ],
              if (assignee.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(loc.translate('reqAssignee').replaceAll('{name}', assignee), style: secondary),
              ],
              if (reply.isNotEmpty) _Reply(reply),
            ],
          ),
        ),
        children: [
          Text(loc.translate('reqHistory'), style: Theme.of(context).textTheme.labelLarge),
          _History(request.id),
        ],
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill(this.status);

  final RequestStatus status;

  @override
  Widget build(BuildContext context) {
    final tone = statusTone(context, status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: tone.background, borderRadius: AppSpacing.borderRadiusPill),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(tone.icon, size: 13, color: tone.color),
          const SizedBox(width: 5),
          Text(
            AppLocalizations.of(context).translate('reqStatus${status.name}'),
            style: TextStyle(
              fontFamily: 'Inter',
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: Theme.of(context).colorScheme.onSurface,
            ),
          ),
        ],
      ),
    );
  }
}

/// Последний ответ виден без раскрытия: ради него список и открывают.
class _Reply extends StatelessWidget {
  const _Reply(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        margin: const EdgeInsets.only(top: 8),
        padding: const EdgeInsets.only(left: 10),
        decoration: BoxDecoration(
          border: Border(left: BorderSide(color: Theme.of(context).colorScheme.primary, width: 3)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              AppLocalizations.of(context).translate('reqReply'),
              style: TextStyle(fontFamily: 'Inter', fontSize: 12, color: requestSecondary(context)),
            ),
            Text(
              text,
              style: TextStyle(fontFamily: 'Inter', fontSize: 14, color: Theme.of(context).colorScheme.onSurface),
            ),
          ],
        ),
      );
}

class _Empty extends StatelessWidget {
  const _Empty({required this.onCreate});

  final VoidCallback onCreate;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 72),
      child: Column(
        children: [
          Icon(LucideIcons.inbox, size: 44, color: requestSecondary(context)),
          const SizedBox(height: 12),
          Text(loc.translate('reqEmpty'), style: Theme.of(context).textTheme.displaySmall),
          const SizedBox(height: 4),
          Text(
            loc.translate('reqEmptyInfo'),
            textAlign: TextAlign.center,
            style: TextStyle(color: requestSecondary(context)),
          ),
          const SizedBox(height: 16),
          TextButton(onPressed: onCreate, child: Text(loc.translate('reqCreate'))),
        ],
      ),
    );
  }
}

class _History extends ConsumerWidget {
  const _History(this.id);

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = requestCommentsProvider(id);
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: ref.watch(provider).when(
            loading: () => const LinearProgressIndicator(),
            error: (error, _) => _Retry(message: uiError(error), retry: () => ref.invalidate(provider)),
            data: (comments) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (comments.isEmpty) Text(AppLocalizations.of(context).translate('reqNoReplies')),
                for (final text in comments) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(text)),
              ],
            ),
          ),
    );
  }
}

class _Retry extends StatelessWidget {
  const _Retry({required this.message, required this.retry});

  final String? message;
  final VoidCallback retry;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Column(
          children: [
            Text(errorText(context, message), textAlign: TextAlign.center),
            TextButton(onPressed: retry, child: Text(AppLocalizations.of(context).translate('retry'))),
          ],
        ),
      );
}
