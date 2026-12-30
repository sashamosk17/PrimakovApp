import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../config/app_colors.dart';
import '../config/app_localizations.dart';
import '../config/app_spacing.dart';
import '../config/app_typography.dart';
import '../services/api/user_service.dart';
import 'suggestion_list.dart';

List<String> _words(String text) =>
    text.toLowerCase().replaceAll('ё', 'е').split(RegExp(r'[\s\-]+')).where((word) => word.isNotEmpty).toList();

/// Учителя, у которых каждое слово запроса — начало фамилии, имени или отчества.
/// Найденные по фамилии — выше.
List<Teacher> searchTeachers(List<Teacher> teachers, String query) {
  final words = _words(query);
  final found = teachers.where((teacher) {
    final name = _words(teacher.fullName);
    return words.every((word) => name.any((part) => part.startsWith(word)));
  }).toList();
  if (words.isEmpty) return found;
  bool byLastName(Teacher teacher) => _words(teacher.lastName).any((part) => part.startsWith(words.first));
  return [...found.where(byLastName), ...found.where((teacher) => !byLastName(teacher))];
}

/// Поле поиска учителя с подсказками. Правка текста снимает выбор.
class TeacherPicker extends StatefulWidget {
  const TeacherPicker({super.key, required this.teachers, required this.selectedId, required this.onChanged});

  final List<Teacher> teachers;
  final String? selectedId;
  final ValueChanged<String?> onChanged;

  @override
  State<TeacherPicker> createState() => _TeacherPickerState();
}

class _TeacherPickerState extends State<TeacherPicker> {
  late final _query = TextEditingController(
    text: widget.teachers.where((teacher) => teacher.id == widget.selectedId).firstOrNull?.fullName,
  );
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _focus.addListener(_rebuild);
  }

  @override
  void dispose() {
    _query.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _rebuild() => setState(() {});

  void _select(Teacher teacher) {
    _query.text = teacher.fullName;
    _focus.unfocus();
    widget.onChanged(teacher.id);
  }

  void _onEdited(String _) {
    setState(() {});
    if (widget.selectedId != null) widget.onChanged(null);
  }

  void _clear() {
    _query.clear();
    _onEdited('');
    _focus.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final muted =
        Theme.of(context).brightness == Brightness.dark ? AppColors.darkTextSecondary : AppColors.textSecondary;
    final isOpen = _focus.hasFocus && widget.selectedId == null;
    final found = isOpen ? searchTeachers(widget.teachers, _query.text) : const <Teacher>[];

    OutlineInputBorder border(Color color, double width) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppSpacing.radiusInput),
          borderSide: BorderSide(color: color, width: width),
        );

    // TapRegion: с мышью нажатие на подсказку не считается нажатием мимо поля
    return TextFieldTapRegion(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: _query,
            focusNode: _focus,
            onChanged: _onEdited,
            onSubmitted: (_) {
              if (found.length == 1) _select(found.single);
            },
            // Запас снизу, чтобы клавиатура не закрывала подсказки
            scrollPadding: const EdgeInsets.fromLTRB(20, 20, 20, 220),
            autocorrect: false,
            textCapitalization: TextCapitalization.words,
            textInputAction: TextInputAction.done,
            style: AppTypography.bodyLarge.copyWith(color: colors.onSurface),
            decoration: InputDecoration(
              hintText: l10n.translate('trPickTeacherHint'),
              hintStyle: AppTypography.bodyLarge.copyWith(color: muted),
              filled: true,
              fillColor: colors.surfaceContainerLowest,
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              prefixIcon: Icon(LucideIcons.search, size: 20, color: muted),
              suffixIcon: _query.text.isEmpty
                  ? null
                  : IconButton(
                      tooltip: l10n.translate('trClear'),
                      icon: Icon(LucideIcons.x, size: 18, color: muted),
                      onPressed: _clear,
                    ),
              enabledBorder: border(colors.surfaceContainerHighest, 1),
              focusedBorder: border(colors.primary, 1.5),
            ),
          ),
          if (found.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: SuggestionList(
                maxHeight: 264,
                options: [for (final teacher in found) (label: teacher.fullName, value: teacher)],
                onSelected: _select,
              ),
            )
          else if (isOpen)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Text(l10n.translate('trNobodyFound'), style: AppTypography.bodyMedium.copyWith(color: muted)),
            ),
        ],
      ),
    );
  }
}
