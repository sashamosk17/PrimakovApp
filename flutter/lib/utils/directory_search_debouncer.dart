import 'dart:async';

/// Commit a directory query after typing stops. Clearing takes effect immediately.
class DirectorySearchDebouncer {
  DirectorySearchDebouncer(this._commit);

  final void Function(String) _commit;
  Timer? _timer;

  void call(String input) {
    _timer?.cancel();
    final query = input.trim();
    if (query.isEmpty) {
      _commit('');
      return;
    }
    _timer = Timer(const Duration(milliseconds: 300), () => _commit(query));
  }

  void dispose() => _timer?.cancel();
}
