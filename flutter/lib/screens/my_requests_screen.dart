import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/ui_error.dart';
import '../models/api_models.dart';
import '../providers/request_provider.dart';
import 'create_request_screen.dart';

class MyRequestsScreen extends ConsumerStatefulWidget {
  const MyRequestsScreen({super.key});
  @override
  ConsumerState<MyRequestsScreen> createState() => _MyRequestsState();
}

class _MyRequestsState extends ConsumerState<MyRequestsScreen> {
  final scroll = ScrollController();
  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      if (mounted) refresh();
    });
  }

  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  Future<void> refresh() async {
    ref.invalidate(requestCommentsProvider);
    await ref.read(requestProvider.notifier).fetchUserRequests();
  }

  @override
  Widget build(BuildContext context) {
    final en = Localizations.localeOf(context).languageCode == 'en';
    final state = ref.watch(requestProvider);
    return Scaffold(
        appBar:
            AppBar(title: Text(en ? 'My requests' : 'Мои заявки'), actions: [
          IconButton(
              tooltip: en ? 'Refresh' : 'Обновить',
              icon: const Icon(Icons.refresh),
              onPressed: state.isLoading ? null : refresh)
        ]),
        body: SafeArea(
            child: Column(children: [
          Padding(
              padding: const EdgeInsets.all(12),
              child: FilledButton.icon(
                  onPressed: state.isLoading
                      ? null
                      : () async {
                          await Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                  builder: (_) => const CreateRequestScreen()));
                          if (mounted && scroll.hasClients) scroll.jumpTo(0);
                        },
                  icon: const Icon(Icons.add),
                  label: Text(en ? 'New request' : 'Новая заявка'))),
          if (state.isLoading) const LinearProgressIndicator(),
          if (state.error != null) _Retry(message: state.error, retry: refresh),
          if (state.requests.isEmpty && !state.isLoading && state.error == null)
            Expanded(
                child: Center(
                    child: Text(en ? 'No requests yet' : 'Заявок пока нет')))
          else
            Expanded(
                child: RefreshIndicator(
                    onRefresh: refresh,
                    child: ListView.builder(
                        controller: scroll,
                        physics: const AlwaysScrollableScrollPhysics(),
                        itemCount:
                            state.requests.length + (state.hasMore ? 1 : 0),
                        itemBuilder: (context, index) {
                          if (index == state.requests.length)
                            return TextButton(
                                onPressed: state.isLoading
                                    ? null
                                    : () => ref
                                        .read(requestProvider.notifier)
                                        .fetchUserRequests(more: true),
                                child: Text(en ? 'Load more' : 'Показать ещё'));
                          final item = state.requests[index];
                          final status = switch (item.status) {
                            RequestStatus.PENDING => en ? 'Pending' : 'Ожидает',
                            RequestStatus.IN_PROGRESS =>
                              en ? 'In progress' : 'В работе',
                            RequestStatus.COMPLETED =>
                              en ? 'Completed' : 'Выполнено',
                            RequestStatus.CANCELLED =>
                              en ? 'Cancelled' : 'Отменено',
                          };
                          return ExpansionTile(
                              key: ValueKey(item.id),
                              title: Text(item.title),
                              subtitle: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(status),
                                    if (item.notes?.trim().isNotEmpty == true)
                                      Text(item.notes!),
                                  ]),
                              expandedCrossAxisAlignment:
                                  CrossAxisAlignment.start,
                              childrenPadding:
                                  const EdgeInsets.fromLTRB(16, 0, 16, 16),
                              children: [
                                Text(item.description),
                                const SizedBox(height: 12),
                                Text(en ? 'Reply history' : 'История ответов',
                                    style:
                                        Theme.of(context).textTheme.titleSmall),
                                _History(item.id)
                              ]);
                        })))
        ])));
  }
}

class _History extends ConsumerWidget {
  final String id;
  const _History(this.id);
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = requestCommentsProvider(id);
    return ref.watch(provider).when(
        loading: () => const LinearProgressIndicator(),
        error: (error, _) => _Retry(
            message: uiError(error), retry: () => ref.invalidate(provider)),
        data: (comments) => comments.isEmpty
            ? Text(Localizations.localeOf(context).languageCode == 'en'
                ? 'No replies yet'
                : 'Ответов пока нет')
            : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                for (final text in comments)
                  Padding(
                      padding: const EdgeInsets.only(top: 8), child: Text(text))
              ]));
  }
}

class _Retry extends StatelessWidget {
  final String? message;
  final VoidCallback retry;
  const _Retry({required this.message, required this.retry});
  @override
  Widget build(BuildContext context) => Column(children: [
        Text(errorText(context, message), textAlign: TextAlign.center),
        TextButton(
            onPressed: retry,
            child: Text(Localizations.localeOf(context).languageCode == 'en'
                ? 'Retry'
                : 'Повторить'))
      ]);
}
