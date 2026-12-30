import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../config/app_localizations.dart';
import '../../models/survey.dart';
import '../../providers/survey_provider.dart';
import '../../widgets/primakov_card.dart';
import 'survey_form_screen.dart';
import 'survey_scaffold.dart';

/// Анкеты ученика: по одной на каждого учителя, который у него ведёт, или на выбранного администрацией.
class SurveysScreen extends ConsumerWidget {
  const SurveysScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context).translate;
    final lang = Localizations.localeOf(context).languageCode;
    final colors = SurveyColors.of(context);
    return SurveyScaffold(
      title: t('surveyTitle'),
      body: SurveyList<OpenSurvey>(
        items: ref.watch(openSurveysProvider),
        empty: t('surveyNone'),
        onRefresh: () async => ref.invalidate(openSurveysProvider),
        header: Text(t('surveyAnonymous'), style: TextStyle(fontSize: 14, height: 1.4, color: colors.secondary)),
        builder: (survey) => survey.subject != null ? [
          for (final teacher in survey.teachers) _TeacherCard(survey: survey, teacher: teacher, hint: _hint(survey, t, lang)),
        ] : [
          Text(survey.titleFor(lang),
              style: TextStyle(fontFamily: 'Manrope', fontSize: 18, fontWeight: FontWeight.w700, color: colors.text)),
          Text(_until(survey, t, lang), style: TextStyle(fontSize: 14, height: 1.4, color: colors.secondary)),
          if (survey.teachers.isEmpty) Text(t('surveyNoTeachers'), style: TextStyle(color: colors.secondary)),
          for (final teacher in survey.teachers) _TeacherCard(survey: survey, teacher: teacher),
        ],
      ),
    );
  }
}

String _until(OpenSurvey survey, String Function(String) t, String lang) =>
    t('surveyUntil').replaceFirst('{date}', DateFormat('d MMMM', lang).format(survey.endsOn));

/// Название по умолчанию повторяет заголовок экрана, поэтому показываем только своё.
String _hint(OpenSurvey survey, String Function(String) t, String lang) {
  final title = survey.titleFor(lang);
  return [if (title != t('surveyTitle')) title, _until(survey, t, lang)].join(' · ');
}

class _TeacherCard extends StatelessWidget {
  const _TeacherCard({required this.survey, required this.teacher, this.hint});

  final OpenSurvey survey;
  final SurveyTeacher teacher;
  final String? hint;

  @override
  Widget build(BuildContext context) {
    final t = AppLocalizations.of(context).translate;
    final colors = SurveyColors.of(context);
    final done = teacher.isCompleted;
    return PrimakovCard(
      onTap: done
          ? null
          : () => Navigator.of(context).push(
              MaterialPageRoute<void>(builder: (_) => SurveyFormScreen(survey: survey, teacher: teacher))),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(teacher.name,
                style: TextStyle(fontFamily: 'Manrope', fontSize: 16, fontWeight: FontWeight.w700, color: colors.text)),
            Text(teacher.subjects.join(', '), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: colors.text)),
            if (hint case final hint?) Text(hint, style: TextStyle(fontSize: 13, color: colors.secondary)),
            const SizedBox(height: 6),
            Text(t(done ? 'surveySent' : 'surveyFill'),
                style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: done ? colors.secondary : colors.primary)),
          ]),
        ),
        Icon(done ? LucideIcons.check : LucideIcons.chevronRight, size: 20, color: done ? colors.secondary : colors.primary),
      ]),
    );
  }
}
