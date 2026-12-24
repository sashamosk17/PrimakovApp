import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../domain/campus_map.dart';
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
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final bool isOpen;
  final VoidCallback onBack;
  final VoidCallback onClear;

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
    final found = map.search(query);
    return Material(
      type: MaterialType.transparency,
      child: Container(
        clipBehavior: Clip.antiAlias,
        decoration: campusSurface(context, radius: 18),
        child: found.isEmpty
            ? Padding(
                padding: const EdgeInsets.all(24),
                child: Text(loc.translate('campusMapNothing'), textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: secondary)),
              )
            : ListView.builder(
                shrinkWrap: true,
                padding: const EdgeInsets.symmetric(vertical: 6),
                keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                itemCount: found.length,
                itemBuilder: (context, index) {
                  final object = found[index];
                  final parent = object.parentId == null ? null : map.objectById(object.parentId!);
                  return ListTile(
                    minVerticalPadding: 8,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16),
                    leading: Icon(object.category.icon, size: 20, color: palette.category(object.category)),
                    title: Text(object.name.of(language), style: TextStyle(fontSize: 15, color: theme.colorScheme.onSurface)),
                    subtitle: Text(
                      parent?.name.of(language) ?? loc.translate(object.category.labelKey),
                      style: TextStyle(fontSize: 12.5, color: secondary),
                    ),
                    onTap: () => onSelect(object.id),
                  );
                },
              ),
      ),
    );
  }
}
