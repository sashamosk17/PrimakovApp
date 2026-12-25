import 'dart:math' as math;

import 'campus_map.dart';

class CampusSearchHit {
  const CampusSearchHit(this.object, {this.reason, this.score = 0});

  final CampusObject object;

  /// Меньше — ближе к запросу.
  final double score;

  /// Что внутри объекта совпало, если дело не в названии.
  final LocalizedText? reason;
}

/// Все слова запроса должны найтись. Название весомее синонима, синоним — наполнения; начало слова весомее середины.
List<CampusSearchHit> searchCampus(CampusMap map, String query) {
  final words = searchWords(_plainNumbers(query));
  // «?» — не пустой запрос: показывать в ответ весь список нечестно
  if (words.isEmpty && query.trim().isNotEmpty) return const [];
  if (words.isEmpty) return [for (final o in map.objects) CampusSearchHit(o)];
  final hits = <(double, int, CampusSearchHit)>[];
  for (final (index, object) in map.objects.indexed) {
    final names = [...object.name.all, ...object.short.all].expand(searchWords).toSet();
    final keywords = object.keywords.expand(searchWords).toSet();
    var total = 0.0;
    LocalizedText? reason;
    for (final word in words) {
      final byName = wordDistance(word, names), byKeyword = wordDistance(word, keywords) + 1;
      var best = math.min(byName, byKeyword), closest = byName;
      for (final feature in object.features) {
        final d = wordDistance(word, feature.all.expand(searchWords)) + 1.5;
        if (d >= closest) continue;
        closest = d;
        // Синоним может совпасть лучше, но человеку понятнее увидеть, что именно есть внутри
        reason = feature;
        best = math.min(best, d);
      }
      total += best;
    }
    if (total.isFinite) hits.add((total + object.priority / 100, index, CampusSearchHit(object, reason: reason, score: total)));
  }
  hits.sort((a, b) => a.$1 != b.$1 ? a.$1.compareTo(b.$1) : a.$2.compareTo(b.$2));
  return [for (final (_, _, hit) in hits) hit];
}

/// 0 — слово целиком, бесконечность — не похоже.
double wordDistance(String word, Iterable<String> candidates) {
  var best = double.infinity;
  final isNumber = int.tryParse(word) != null;
  for (final c in candidates) {
    final d = c == word
        ? 0.0
        : isNumber
            ? double.infinity
            : c.startsWith(word)
                ? .5
                : word.length >= 3 && c.contains(word)
                    ? 2.0
                    : word.length >= 5 && _isOneEditAway(word, c)
                        ? 3.0
                        : double.infinity;
    best = math.min(best, d);
  }
  return best;
}

/// Одна замена, вставка или пропуск; недописанное слово сравнивается с началом [full].
bool _isOneEditAway(String typed, String full) {
  var i = 0;
  while (i < typed.length && i < full.length && typed[i] == full[i]) {
    i++;
  }
  if (i == 0) return false;
  bool rest(int a, int b) => a <= typed.length && b <= full.length && full.substring(b).startsWith(typed.substring(a));
  return rest(i + 1, i + 1) || rest(i + 1, i) || rest(i, i + 1);
}

/// «5а», «5 «А»», «9-й», «11th» — просто номер класса.
String _plainNumbers(String query) => query.toLowerCase().replaceAllMapped(
      RegExp(r'(\d+)[\s\-«"]*(?:ый|ой|ий|й|го|st|nd|rd|th|[а-д]|[a-d])(?![a-zа-яё0-9])'),
      (m) => '${m[1]} ',
    );

List<String> searchWords(String text) =>
    [for (final w in text.toLowerCase().replaceAll('ё', 'е').split(RegExp('[^a-zа-я0-9]+'))) if (w.isNotEmpty) w];
