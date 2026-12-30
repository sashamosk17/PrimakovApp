import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../../config/app_colors.dart';
import '../../../config/app_localizations.dart';
import '../../../models/grades.dart';

/// Калькулятор оценки: каким станет балл, если получить ещё оценки.
class GradeCalculatorSheet extends StatefulWidget {
  final SubjectGradeSummary? initialSubject;

  /// Хотя бы один предмет.
  final List<SubjectGradeSummary> allSummaries;

  const GradeCalculatorSheet({
    super.key,
    this.initialSubject,
    required this.allSummaries,
  });

  @override
  State<GradeCalculatorSheet> createState() => _GradeCalculatorSheetState();
}

class _GradeCalculatorSheetState extends State<GradeCalculatorSheet> {
  static const _values = [2, 3, 4, 5];
  static const _weights = [1, 2, 3];

  late GpaSimulator _simulator = GpaSimulator(
    summary: widget.initialSubject ?? widget.allSummaries.first,
  );

  /// Выбранная оценка: её добавляет нажатие на коэффициент.
  int? _grade;
  final _initialChipKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    // Предмет из конца списка: его чип за краем строки
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final chip = _initialChipKey.currentContext;
      if (chip != null) Scrollable.ensureVisible(chip, alignment: 0.5);
    });
  }

  bool get _isDark => Theme.of(context).brightness == Brightness.dark;
  Color get _textPrimary =>
      _isDark ? AppColors.darkTextPrimary : AppColors.onSurface;
  Color get _textSecondary =>
      _isDark ? AppColors.darkTextSecondary : AppColors.secondary;
  Color get _accent => _isDark ? AppColors.inversePrimary : AppColors.primary;

  Color get _onAccent => _isDark ? AppColors.onPrimaryFixed : Colors.white;

  String _tr(String key) => AppLocalizations.of(context).translate(key);

  void _selectSubject(SubjectGradeSummary subject) {
    HapticFeedback.selectionClick();
    setState(() {
      _simulator = GpaSimulator(summary: subject);
      _grade = null;
    });
  }

  void _selectGrade(int value) {
    HapticFeedback.selectionClick();
    setState(() => _grade = value);
  }

  void _addGrade(int value, int weight) {
    HapticFeedback.heavyImpact();
    setState(() {
      _simulator.addHypotheticalGrade(
        value: value,
        weight: weight.toDouble(),
        label: '$value × $weight',
      );
      _grade = null;
    });
  }

  void _removeGrade(int index) {
    HapticFeedback.lightImpact();
    setState(() => _simulator.removeHypotheticalGrade(index));
  }

  void _reset() {
    HapticFeedback.mediumImpact();
    setState(_simulator.reset);
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: BoxConstraints(
        maxHeight: MediaQuery.sizeOf(context).height * 0.9,
      ),
      decoration: BoxDecoration(
        color: _isDark ? const Color(0xFF1E2024) : Colors.white,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _buildHandle(),
              const SizedBox(height: 16),
              _buildHeader(),
              const SizedBox(height: 16),
              if (widget.allSummaries.length > 1) ...[
                _buildSubjects(),
                const SizedBox(height: 16),
              ],
              _buildResult(),
              const SizedBox(height: 18),
              _buildCaption('chooseGrade'),
              const SizedBox(height: 8),
              _buildGrades(),
              const SizedBox(height: 16),
              _buildCaption('tapGradeWeight'),
              const SizedBox(height: 8),
              _buildWeightButtons(),
              if (_simulator.hypotheticalGrades.isNotEmpty) ...[
                const SizedBox(height: 16),
                _buildCaption('addedGrades'),
                const SizedBox(height: 4),
                _buildAddedGrades(),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHandle() => Center(
        child: Container(
          width: 36,
          height: 4,
          decoration: BoxDecoration(
            color: _isDark ? Colors.white24 : Colors.black12,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
      );

  Widget _buildCaption(String key) => Text(
        _tr(key),
        style: TextStyle(
          fontFamily: 'Manrope',
          fontSize: 13,
          fontWeight: FontWeight.w700,
          color: _textSecondary,
        ),
      );

  /// При крупном шрифте «Сбросить» уходит на свою строку.
  Widget _buildHeader() => SizedBox(
        width: double.infinity,
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                ExcludeSemantics(
                  child: Icon(LucideIcons.calculator, color: _accent, size: 22),
                ),
                const SizedBox(width: 10),
                Flexible(
                  child: Text(
                    _tr('gradeCalculator'),
                    style: TextStyle(
                      fontFamily: 'Manrope',
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: _textPrimary,
                    ),
                  ),
                ),
              ],
            ),
            if (_simulator.hypotheticalGrades.isNotEmpty)
              TextButton(
                onPressed: _reset,
                style: TextButton.styleFrom(foregroundColor: _accent),
                child: Text(_tr('resetGrades')),
              ),
          ],
        ),
      );

  Widget _buildSubjects() => SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            for (final subject in widget.allSummaries)
              Padding(
                key: subject == (widget.initialSubject ?? widget.allSummaries.first)
                    ? _initialChipKey
                    : null,
                padding: const EdgeInsets.only(right: 6),
                child: _buildSubjectChip(subject),
              ),
          ],
        ),
      );

  Widget _buildSubjectChip(SubjectGradeSummary subject) {
    final isSelected = subject.subjectName == _simulator.summary.subjectName;
    return ChoiceChip(
      label: Text(
        subject.subjectName,
        style: TextStyle(
          fontFamily: 'Manrope',
          fontSize: 12,
          fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
          color: isSelected ? Colors.white : _textPrimary,
        ),
      ),
      selected: isSelected,
      showCheckmark: false,
      selectedColor: AppColors.primary,
      backgroundColor:
          _isDark ? const Color(0xFF2C2E33) : AppColors.surfaceContainerLow,
      onSelected: (selected) {
        if (selected) _selectSubject(subject);
      },
    );
  }

  Widget _buildResult() {
    final hasGrades = _simulator.projectedMark != null;
    final hasCurrent = _simulator.summary.grades.isNotEmpty;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: _isDark ? const Color(0xFF282A30) : AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: _accent.withValues(alpha: 0.2)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildFigure(
            'currentScore',
            'current-score',
            hasCurrent ? _simulator.currentScore.toStringAsFixed(2) : '—',
          ),
          _buildFigure(
            'projectedScore',
            'projected-score',
            hasGrades ? _simulator.simulatedScore.toStringAsFixed(2) : '—',
          ),
          _buildFigure(
            'projectedMark',
            'projected-mark',
            '${_simulator.projectedMark ?? '—'}',
            color: _accent,
          ),
        ],
      ),
    );
  }

  Widget _buildFigure(
    String captionKey,
    String valueKey,
    String value, {
    Color? color,
  }) =>
      Expanded(
        child: MergeSemantics(
          child: Column(
            children: [
              Text(
                _tr(captionKey),
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 12,
                  color: _textSecondary,
                ),
              ),
              const SizedBox(height: 4),
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  value,
                  key: ValueKey(valueKey),
                  style: TextStyle(
                    fontFamily: 'Manrope',
                    fontSize: 24,
                    fontWeight: FontWeight.w800,
                    color: color ?? _textPrimary,
                  ),
                ),
              ),
            ],
          ),
        ),
      );

  Widget _buildGrades() => _buildButtonRow([
        for (final value in _values)
          _buildButton(
            key: 'grade-$value',
            text: '$value',
            semantics: '${_tr('gradeValue')} $value',
            isSelected: value == _grade,
            onPressed: () => _selectGrade(value),
          ),
      ]);

  Widget _buildWeightButtons() {
    final grade = _grade;
    return _buildButtonRow([
      for (final weight in _weights)
        _buildButton(
          key: 'add-weight-$weight',
          text: '$weight',
          semantics: grade == null
              ? '${_tr('gradeWeight')} $weight'
              : '${_tr('addGrade')} $grade, ${_tr('gradeWeight')} $weight',
          onPressed: grade == null ? null : () => _addGrade(grade, weight),
        ),
    ]);
  }

  Widget _buildButtonRow(List<Widget> buttons) => Row(
        children: [
          for (final (index, button) in buttons.indexed) ...[
            if (index > 0) const SizedBox(width: 8),
            Expanded(child: button),
          ],
        ],
      );

  /// [isSelected] задан только у кнопок выбора: остальные ничего не выбирают.
  Widget _buildButton({
    required String key,
    required String text,
    required String semantics,
    required VoidCallback? onPressed,
    bool? isSelected,
  }) {
    final isFilled = isSelected ?? false;
    final color = onPressed == null ? _textSecondary : _accent;
    return MergeSemantics(
      child: Semantics(
        selected: isSelected,
        child: OutlinedButton(
          key: ValueKey(key),
          onPressed: onPressed,
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, 48),
            padding: EdgeInsets.zero,
            backgroundColor: isFilled ? color : color.withValues(alpha: 0.12),
            foregroundColor: isFilled ? _onAccent : _textPrimary,
            disabledForegroundColor: _textSecondary,
            side: BorderSide(color: color),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
          ),
          child: Text(
            text,
            semanticsLabel: semantics,
            style: const TextStyle(
              fontFamily: 'Manrope',
              fontSize: 18,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildAddedGrades() => Wrap(
        spacing: 6,
        children: [
          for (final (index, grade) in _simulator.hypotheticalGrades.indexed)
            InputChip(
              label: Text(
                grade.label,
                semanticsLabel: '${grade.label}, ${_tr('delete')}',
                style: TextStyle(
                  fontFamily: 'Manrope',
                  fontSize: 13,
                  fontWeight: FontWeight.bold,
                  color: _textPrimary,
                ),
              ),
              // Нажатие в любом месте: сам крестик меньше 48.
              onPressed: () => _removeGrade(index),
              onDeleted: () => _removeGrade(index),
              deleteIcon: const Icon(LucideIcons.x, size: 16),
              deleteButtonTooltipMessage: _tr('delete'),
              backgroundColor: _isDark
                  ? const Color(0xFF32353B)
                  : AppColors.surfaceContainer,
              side: BorderSide.none,
            ),
        ],
      );
}
