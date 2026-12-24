import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../domain/campus_map.dart';
import '../domain/campus_search.dart';
import '../rendering/campus_palette.dart';
import 'campus_category_style.dart';
import 'campus_object_card.dart';

class CampusSearchField extends StatelessWidget {
  const CampusSearchField({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.isOpen,
    required this.onBack,
    required this.onClear,
    required this.onSubmit,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final bool isOpen;
  final VoidCallback onBack;
  final VoidCallback onClear;

  /// «Найти» на клавиатуре.
  final VoidCallback onSubmit;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final secondary = theme.brightness == Brightness.dark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    return Material(
      type: MaterialType.transparency,
      child: Container(
        constraints: const BoxConstraints(minHeight: 52),
        decoration: campusSurface(context, radius: 18),
        child: Row(children: [
          IconButton(
            tooltip: MaterialLocalizations.of(context).backButtonTooltip,
            onPressed: onBack,
            icon: Icon(LucideIcons.arrowLeft, size: 20, color: theme.colorScheme.onSurface),
          ),
          Expanded(
            child: TextField(
              controller: controller,
              focusNode: focusNode,
              textInputAction: TextInputAction.search,
              // Пустой результат не закрывает клавиатуру: запрос можно сразу поправить
              onEditingComplete: onSubmit,
              style: TextStyle(fontSize: 15, color: theme.colorScheme.onSurface),
              decoration: InputDecoration(
                hintText: loc.translate('campusMapSearch'),
                hintStyle: TextStyle(fontSize: 15, color: secondary),
                filled: false,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                contentPadding: const EdgeInsets.symmetric(vertical: 14),
              ),
            ),
          ),
          if (isOpen)
            IconButton(
              tooltip: loc.translate('close'),
              onPressed: onClear,
              icon: Icon(LucideIcons.x, size: 18, color: secondary),
            )
          else
            const SizedBox(width: 12),
        ]),
      ),
    );
  }
}

class CampusSearchResults extends StatelessWidget {
  const CampusSearchResults({super.key, required this.map, required this.query, required this.onSelect});

  final CampusMap map;
  final String query;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final language = loc.locale.languageCode;
    final theme = Theme.of(context);
    final secondary = theme.brightness == Brightness.dark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final palette = CampusPalette.of(theme.brightness);
    final found = searchCampus(map, query);
    return Material(
      type: MaterialType.transparency,
      child: Container(
        clipBehavior: Clip.antiAlias,
        decoration: campusSurface(context, radius: 18),
        child: found.isEmpty
            ? Padding(
                padding: const EdgeInsets.all(20),
                child: Semantics(
                  liveRegion: true,
                  child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Text(loc.translate('campusMapNothing'), style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: theme.colorScheme.onSurface)),
                    const SizedBox(height: 4),
                    Text(loc.translate('campusMapNothingHint'), style: TextStyle(fontSize: 13, height: 1.35, color: secondary)),
                  ]),
                ),
              )
            : ListView.builder(
                shrinkWrap: true,
                padding: const EdgeInsets.symmetric(vertical: 6),
                keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                itemCount: found.length,
                itemBuilder: (context, index) {
                  final CampusSearchHit(:object, :reason) = found[index];
                  final parent = object.parentId == null ? null : map.objectById(object.parentId!);
                  return ListTile(
                    minVerticalPadding: 8,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                    leading: Icon(object.category.icon, size: 20, color: palette.category(object.category)),
                    title: Text.rich(_marked(object.name.of(language), query), style: TextStyle(fontSize: 15, color: theme.colorScheme.onSurface)),
                    subtitle: Text.rich(
                      TextSpan(children: [
                        if (reason != null) ...[_marked(reason.of(language), query), const TextSpan(text: ' · ')],
                        TextSpan(text: parent?.short.of(language) ?? loc.translate(object.category.labelKey)),
                      ]),
                      style: TextStyle(fontSize: 12.5, color: secondary),
                    ),
                    onTap: () => onSelect(object.id),
                  );
                },
              ),
      ),
    );
  }

  /// Совпавшая часть — жирным.
  static TextSpan _marked(String name, String query) {
    final needle = query.trim().toLowerCase().replaceAll('ё', 'е');
    final at = needle.isEmpty ? -1 : name.toLowerCase().replaceAll('ё', 'е').indexOf(needle);
    if (at < 0) return TextSpan(text: name);
    final end = at + needle.length;
    return TextSpan(children: [
      TextSpan(text: name.substring(0, at)),
      TextSpan(text: name.substring(at, end), style: const TextStyle(fontWeight: FontWeight.w700)),
      TextSpan(text: name.substring(end)),
    ]);
  }
}
