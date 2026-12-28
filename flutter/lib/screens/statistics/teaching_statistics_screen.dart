import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/app_localizations.dart';
import '../../config/school_time.dart';
import '../../config/ui_error.dart';
import '../../providers/statistics_provider.dart';
import '../../services/api/statistics_service.dart';
import '../../widgets/custom_button.dart';
import '../../widgets/custom_dropdown.dart';
import '../../widgets/primakov_card.dart';
import '../survey/survey_results_screen.dart';
import '../survey/survey_scaffold.dart';

const _mimeTypes = {
  'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'pdf': 'application/pdf',
};

/// Показатели учителя: только его уроки, классы и предметы (BE-297, BE-298).
class TeachingStatisticsScreen extends ConsumerStatefulWidget {
  const TeachingStatisticsScreen({super.key});

  @override
  ConsumerState<TeachingStatisticsScreen> createState() => _TeachingStatisticsScreenState();
}

class _TeachingStatisticsScreenState extends ConsumerState<TeachingStatisticsScreen> {
  TeachingFilter _filter = (days: 30, group: null, subject: null);

  /// Последние загруженные списки: фильтры не исчезают, пока идёт запрос.
  List<String> _groups = const [], _subjects = const [];
  String? _exporting;

  Future<void> _export(String format) async {
    final lang = Localizations.localeOf(context).languageCode;
    setState(() => _exporting = format);
    try {
      final bytes = await ref.read(statisticsServiceProvider).export(_filter, schoolDate(), format: format, lang: lang);
      await ref.read(fileSharerProvider)(bytes, name: 'my-lessons.$format', mimeType: _mimeTypes[format]!);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(context, uiError(error)))));
    } finally {
      if (mounted) setState(() => _exporting = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    String tr(String key) => AppLocalizations.of(context).translate(key);
    final colors = SurveyColors.of(context);
    final provider = teachingStatisticsProvider(_filter);
    final statistics = ref.watch(provider);
    if (statistics.valueOrNull case final data?) {
      _groups = data.groups;
      _subjects = data.subjects;
    }
    Widget filter(String label, String all, String? value, List<String> values, TeachingFilter Function(String?) change) => CustomDropdown<String?>(
          label: label,
          placeholder: all,
          value: value,
          items: [
            DropdownMenuItem(value: null, child: Text(all)),
            for (final item in values) DropdownMenuItem(value: item, child: Text(item, overflow: TextOverflow.ellipsis)),
          ],
          onChanged: (selected) => setState(() => _filter = change(selected)),
        );

    return SurveyScaffold(
      title: tr('teachingTitle'),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(provider);
          // Ошибку показывает сам экран
          await ref.read(provider.future).then((_) {}, onError: (_) {});
        },
        child: SurveyColumn(children: [
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final (days, label) in const [(7, 'teachingWeek'), (30, 'teachingMonth'), (365, 'teachingYear')])
              ChoiceChip(
                label: Text(tr(label)),
                selected: _filter.days == days,
                materialTapTargetSize: MaterialTapTargetSize.padded,
                onSelected: (_) => setState(() => _filter = (days: days, group: _filter.group, subject: _filter.subject)),
              ),
          ]),
          filter(tr('teachingClass'), tr('teachingAllClasses'), _filter.group, _groups,
              (group) => (days: _filter.days, group: group, subject: _filter.subject)),
          filter(tr('teachingSubject'), tr('teachingAllSubjects'), _filter.subject, _subjects,
              (subject) => (days: _filter.days, group: _filter.group, subject: subject)),
          ...statistics.when(
            skipLoadingOnRefresh: false,
            loading: () => const [Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator()))],
            error: (error, _) => [
              Text(errorText(context, uiError(error)), textAlign: TextAlign.center, style: TextStyle(color: colors.secondary)),
              TextButton(onPressed: () => ref.invalidate(provider), child: Text(tr('retry'))),
            ],
            data: (data) => [
              _Numbers(data: data),
              if (data.rows.isEmpty)
                Text(tr('teachingNone'), style: TextStyle(color: colors.secondary))
              else
                _LessonBars(rows: data.rows),
              for (final (format, label) in const [('xlsx', 'teachingExcel'), ('pdf', 'teachingPdf')])
                CustomButton(
                  text: tr(label),
                  type: ButtonType.secondary,
                  isLoading: _exporting == format,
                  onPressed: _exporting == null ? () => _export(format) : null,
                ),
            ],
          ),
          CustomButton(
            text: tr('teachingSurveys'),
            type: ButtonType.tertiary,
            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const SurveyResultsScreen())),
          ),
          Text(tr('teachingNoAttendance'), style: TextStyle(fontSize: 13, color: colors.secondary)),
        ]),
      ),
    );
  }
}

class _Numbers extends StatelessWidget {
  const _Numbers({required this.data});
  final TeachingStatistics data;

  @override
  Widget build(BuildContext context) {
    final colors = SurveyColors.of(context);
    Widget number(String key, int value) => Expanded(
          child: PrimakovCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(AppLocalizations.of(context).translate(key), style: TextStyle(fontSize: 13, color: colors.secondary)),
              Text('$value', style: TextStyle(fontFamily: 'Manrope', fontSize: 32, fontWeight: FontWeight.w700, color: colors.text)),
            ]),
          ),
        );
    return IntrinsicHeight(
      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 12, children: [
        number('teachingLessons', data.lessons),
        number('teachingHomework', data.withHomework),
      ]),
    );
  }
}

/// Полосы по классам и предметам; все значения подписаны, поэтому шкалы нет.
class _LessonBars extends StatelessWidget {
  const _LessonBars({required this.rows});
  final List<TeachingRow> rows;

  @override
  Widget build(BuildContext context) {
    String tr(String key) => AppLocalizations.of(context).translate(key);
    final colors = SurveyColors.of(context);
    final longest = rows.map((row) => row.lessons).reduce((a, b) => a > b ? a : b);
    return PrimakovCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 16, children: [
        Text(tr('teachingByClass'), style: TextStyle(fontFamily: 'Manrope', fontSize: 16, fontWeight: FontWeight.w700, color: colors.text)),
        for (final row in rows)
          MergeSemantics(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 4, children: [
              Text('${row.group} · ${row.subject}', style: TextStyle(fontWeight: FontWeight.w600, color: colors.text)),
              Text('${tr('teachingLessons')}: ${row.lessons} · ${tr('teachingHomework')}: ${row.withHomework}',
                  style: TextStyle(fontSize: 13, color: colors.secondary)),
              FractionallySizedBox(
                widthFactor: row.lessons / longest,
                child: Container(
                  height: 12,
                  decoration: BoxDecoration(color: colors.primary, borderRadius: const BorderRadius.horizontal(right: Radius.circular(4))),
                ),
              ),
            ]),
          ),
      ]),
    );
  }
}
