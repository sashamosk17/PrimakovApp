import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../config/app_colors.dart';
import '../../config/app_localizations.dart';
import '../../config/app_spacing.dart';
import '../../config/app_typography.dart';
import '../../models/api_models.dart';
import '../../providers/auth_provider.dart';
import '../../providers/deadline_provider.dart';
import '../../services/diagnostics/app_log.dart';

/// Открывает форму нового дедлайна.
void showAddDeadlineModal(BuildContext context) {
  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    backgroundColor: Theme.of(context).colorScheme.surface,
    constraints: const BoxConstraints(maxWidth: 560),
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(AppSpacing.radiusLG))),
    builder: (context) => const AddDeadlineScreen(),
  );
}

/// Подсказки, пока у ученика нет своих предметов. Можно ввести и любой другой.
const _commonSubjects = [
  'Алгебра',
  'Английский язык',
  'Биология',
  'Вероятность и статистика',
  'География',
  'Геометрия',
  'Информатика',
  'История',
  'Литература',
  'Математика',
  'Обществознание',
  'Русский язык',
  'Физика',
  'Физкультура',
  'Химия',
];

/// Обязательно только название (FL-66).
class AddDeadlineScreen extends ConsumerStatefulWidget {
  const AddDeadlineScreen({super.key});

  @override
  ConsumerState<AddDeadlineScreen> createState() => _AddDeadlineScreenState();
}

class _AddDeadlineScreenState extends ConsumerState<AddDeadlineScreen> {
  static const _endOfDay = TimeOfDay(hour: 23, minute: 59);

  final _formKey = GlobalKey<FormState>();
  final _titleKey = GlobalKey();
  final _title = TextEditingController();
  final _subject = TextEditingController();
  final _description = TextEditingController();
  final _subjectFocus = FocusNode();

  DateTime? _date;
  TimeOfDay _time = _endOfDay;
  bool _isSaving = false;
  bool _hasFailed = false;

  @override
  void initState() {
    super.initState();
    _subject.addListener(_rebuild);
    _subjectFocus.addListener(_rebuild);
  }

  @override
  void dispose() {
    _title.dispose();
    _subject.dispose();
    _description.dispose();
    _subjectFocus.dispose();
    super.dispose();
  }

  void _rebuild() => setState(() {});

  String _text(String key) => AppLocalizations.of(context).translate(key);

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _date ?? now,
      firstDate: now,
      lastDate: now.add(const Duration(days: 365)),
    );
    if (picked != null && mounted) setState(() => _date = picked);
  }

  Future<void> _pickTime() async {
    final picked = await showTimePicker(
      context: context,
      initialTime: _time,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(alwaysUse24HourFormat: true),
        child: child ?? const SizedBox.shrink(),
      ),
    );
    if (picked != null && mounted) setState(() => _time = picked);
  }

  void _clearDate() => setState(() {
        _date = null;
        _time = _endOfDay;
      });

  void _selectSubject(String subject) {
    _subject.text = subject;
    _subjectFocus.unfocus();
  }

  List<String> _suggestions() {
    final query = _subject.text.trim().toLowerCase();
    final own = ref.watch(allDeadlinesProvider).map((d) => d.subject?.trim() ?? '').where((s) => s.isNotEmpty);
    final matches = {...own, ..._commonSubjects}.where((s) => s.toLowerCase().contains(query)).toList();
    // Совпадения с начала названия — выше
    return [
      ...matches.where((s) => s.toLowerCase().startsWith(query)),
      ...matches.where((s) => !s.toLowerCase().startsWith(query)),
    ].take(4).toList();
  }

  Future<void> _save() async {
    if (_isSaving) return;
    if (!(_formKey.currentState?.validate() ?? false)) {
      // На низком экране ошибка под названием может быть выше видимой части
      final field = _titleKey.currentContext;
      if (field != null) unawaited(Scrollable.ensureVisible(field, duration: const Duration(milliseconds: 200)));
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _isSaving = true;
      _hasFailed = false;
    });

    final date = _date;
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(deadlineProvider.notifier).createDeadline(Deadline(
            id: '',
            title: _title.text.trim(),
            description: _description.text.trim(),
            dueDate: date == null
                ? null
                : DateTime(date.year, date.month, date.day, _time.hour, _time.minute).toIso8601String(),
            userId: ref.read(userIdProvider) ?? '',
            status: DeadlineStatus.PENDING,
            subject: _subject.text.trim(),
            createdAt: '',
          ));
      if (!mounted) return;
      messenger.showSnackBar(SnackBar(content: Text(_text('dlSaved'))));
      // Шторку могли закрыть, пока шёл запрос: второй pop снял бы экран под ней
      if (ModalRoute.of(context)?.isCurrent ?? false) Navigator.of(context).pop();
    } on Exception catch (e, stack) {
      AppLog.failure('deadline form', e, stack);
      // Сообщение внутри формы: SnackBar остался бы под шторкой
      if (mounted) {
        setState(() {
          _isSaving = false;
          _hasFailed = true;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: Form(
        key: _formKey,
        // Прокручивается всё, вместе с кнопкой: в альбомной ориентации с клавиатурой места почти нет
        child: SingleChildScrollView(child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 0, 12, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(_text('dlNew'), style: AppTypography.headlineMedium.copyWith(color: colors.onSurface)),
                  ),
                  IconButton(
                    tooltip: MaterialLocalizations.of(context).closeButtonTooltip,
                    icon: Icon(LucideIcons.x, color: colors.onSurface),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
            ),
            AbsorbPointer(
              absorbing: _isSaving,
              child: Padding(padding: const EdgeInsets.fromLTRB(24, 4, 24, 8), child: _buildFields()),
            ),
            if (_hasFailed)
              Semantics(
                liveRegion: true,
                child: Container(
                  width: double.infinity,
                  margin: const EdgeInsets.fromLTRB(24, 8, 24, 0),
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  decoration: BoxDecoration(
                    color: colors.errorContainer,
                    borderRadius: BorderRadius.circular(AppSpacing.radiusInput),
                  ),
                  child: Text(_text('dlFailed'), style: AppTypography.bodyMedium.copyWith(color: colors.onErrorContainer)),
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 16, 24, 24),
              child: FilledButton(
                onPressed: _isSaving ? null : _save,
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                  backgroundColor: colors.primary,
                  foregroundColor: colors.onPrimary,
                  textStyle: AppTypography.button,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppSpacing.radiusButton)),
                ),
                child: _isSaving
                    ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                    : Text(_text('save')),
              ),
            ),
          ],
        )),
      ),
    );
  }

  Widget _buildFields() {
    final date = _date;
    final lang = Localizations.localeOf(context).languageCode;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Labeled(
          key: _titleKey,
          label: _text('dlName'),
          child: TextFormField(
            controller: _title,
            maxLength: 200,
            textCapitalization: TextCapitalization.sentences,
            textInputAction: TextInputAction.done,
            autovalidateMode: AutovalidateMode.onUserInteraction,
            validator: (value) => (value ?? '').trim().isEmpty ? _text('dlNameRequired') : null,
            decoration: _decoration(hint: _text('dlNameHint')),
          ),
        ),
        const SizedBox(height: 20),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: _Labeled(
                label: _text('dlDate'),
                child: _PickerField(
                  icon: LucideIcons.calendarDays,
                  label: _text('dlDate'),
                  value: date == null ? null : DateFormat('d MMM', lang).format(date),
                  placeholder: _text('dlNoDate'),
                  onTap: _pickDate,
                  onClear: date == null ? null : _clearDate,
                  clearLabel: _text('dlClearDate'),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _Labeled(
                label: _text('dlTime'),
                child: _PickerField(
                  icon: LucideIcons.clock,
                  label: _text('dlTime'),
                  value: date == null
                      ? null
                      : MaterialLocalizations.of(context).formatTimeOfDay(_time, alwaysUse24HourFormat: true),
                  placeholder: '—',
                  onTap: date == null ? null : _pickTime,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 20),
        _buildSubject(),
        const SizedBox(height: 20),
        _Labeled(
          label: _text('dlDetails'),
          child: TextFormField(
            controller: _description,
            maxLength: 1000,
            minLines: 3,
            maxLines: 6,
            textCapitalization: TextCapitalization.sentences,
            decoration: _decoration(hint: _text('dlDetailsHint')),
          ),
        ),
      ],
    );
  }

  Widget _buildSubject() {
    final colors = Theme.of(context).colorScheme;
    final suggestions = _subjectFocus.hasFocus ? _suggestions() : const <String>[];

    // TapRegion: на ПК и планшете с мышью нажатие на подсказку не считается нажатием мимо поля
    return TextFieldTapRegion(
      child: _Labeled(
        label: _text('subject'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextFormField(
              controller: _subject,
              focusNode: _subjectFocus,
              // Запас снизу, чтобы клавиатура не закрывала подсказки
              scrollPadding: const EdgeInsets.fromLTRB(20, 20, 20, 220),
              maxLength: 100,
              textCapitalization: TextCapitalization.sentences,
              textInputAction: TextInputAction.done,
              decoration: _decoration(
                hint: _text('dlNoSubject'),
                icon: LucideIcons.bookOpen,
                suffix: _subject.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: _text('dlNoSubject'),
                        icon: const Icon(LucideIcons.x, size: 18),
                        onPressed: () => _selectSubject(''),
                      ),
              ),
            ),
            if (suggestions.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Material(
                  color: colors.surfaceContainerLowest,
                  clipBehavior: Clip.antiAlias,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(AppSpacing.radiusInput),
                    side: BorderSide(color: colors.surfaceContainerHighest),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (_subject.text.isEmpty) _suggestion(_text('dlNoSubject'), ''),
                      for (final subject in suggestions) _suggestion(subject, subject),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _suggestion(String label, String subject) => InkWell(
        onTap: () => _selectSubject(subject),
        child: Container(
          constraints: const BoxConstraints(minHeight: AppSpacing.minTouchTarget),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          alignment: Alignment.centerLeft,
          child: Text(label, style: AppTypography.bodyLarge.copyWith(color: Theme.of(context).colorScheme.onSurface)),
        ),
      );

  InputDecoration _decoration({required String hint, IconData? icon, Widget? suffix}) {
    final colors = Theme.of(context).colorScheme;
    OutlineInputBorder border(Color? color) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppSpacing.radiusInput),
          borderSide: color == null ? BorderSide.none : BorderSide(color: color, width: 1.5),
        );
    final muted = _mutedColor(context);

    return InputDecoration(
      hintText: hint,
      hintStyle: AppTypography.bodyLarge.copyWith(color: muted),
      counterText: '',
      errorMaxLines: 2,
      filled: true,
      fillColor: colors.surfaceContainerLow,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      prefixIcon: icon == null ? null : Icon(icon, size: 20, color: muted),
      suffixIcon: suffix,
      border: border(null),
      enabledBorder: border(null),
      focusedBorder: border(colors.primary),
      errorBorder: border(colors.error),
      focusedErrorBorder: border(colors.error),
    );
  }
}

Color _mutedColor(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark ? AppColors.darkTextSecondary : AppColors.textSecondary;

/// Подпись над полем.
class _Labeled extends StatelessWidget {
  const _Labeled({super.key, required this.label, required this.child});

  final String label;
  final Widget child;

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(label, style: AppTypography.labelMedium.copyWith(color: _mutedColor(context))),
          const SizedBox(height: 6),
          child,
        ],
      );
}

/// Поле, которое открывает выбор даты или времени. Без [onTap] недоступно.
class _PickerField extends StatelessWidget {
  const _PickerField({
    required this.icon,
    required this.label,
    required this.value,
    required this.placeholder,
    required this.onTap,
    this.onClear,
    this.clearLabel,
  });

  final IconData icon;
  final String label;
  final String? value;
  final String placeholder;
  final VoidCallback? onTap;
  final VoidCallback? onClear;
  final String? clearLabel;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final muted = _mutedColor(context);

    return Opacity(
      opacity: onTap == null ? 0.5 : 1,
      child: Material(
        color: colors.surfaceContainerLow,
        borderRadius: BorderRadius.circular(AppSpacing.radiusInput),
        clipBehavior: Clip.antiAlias,
        child: Row(
          children: [
            Expanded(
              child: Semantics(
                button: true,
                enabled: onTap != null,
                label: label,
                child: InkWell(
                  onTap: onTap,
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 52),
                    padding: EdgeInsets.fromLTRB(12, 14, onClear == null ? 12 : 0, 14),
                    child: Row(
                      children: [
                        Icon(icon, size: 20, color: muted),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            value ?? placeholder,
                            style: AppTypography.bodyLarge.copyWith(color: value == null ? muted : colors.onSurface),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            if (onClear != null)
              IconButton(
                tooltip: clearLabel,
                icon: Icon(LucideIcons.x, size: 18, color: muted),
                onPressed: onClear,
              ),
          ],
        ),
      ),
    );
  }
}
