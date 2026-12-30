import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../config/app_localizations.dart';
import '../../models/survey.dart';
import '../../providers/survey_provider.dart';
import '../../widgets/primakov_card.dart';
import 'survey_scaffold.dart';

/// Результаты СОП учителя: только свои и только открытые администрацией.
class SurveyResultsScreen extends ConsumerWidget {
  const SurveyResultsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = AppLocalizations.of(context).translate;
    final lang = Localizations.localeOf(context).languageCode;
    final colors = SurveyColors.of(context);
    final heading = TextStyle(fontFamily: 'Manrope', fontSize: 15, fontWeight: FontWeight.w700, color: colors.text);
    final hint = TextStyle(fontSize: 13, color: colors.secondary);
    final date = DateFormat('dd.MM.yyyy');

    Widget result(SurveyQuestionResult item) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(spacing: 12, children: [
            Expanded(child: Text(item.question.textFor(lang), style: TextStyle(fontSize: 14, color: colors.text))),
            item.average == null
                ? Text(t('surveyFew'), style: hint)
                : Text(NumberFormat('0.00', lang).format(item.average), style: heading.copyWith(fontSize: 20)),
          ]),
          Text(
            '${t('surveyRated')}: ${item.rated}${item.unsure > 0 ? ', ${t('surveyUnsureCount')}: ${item.unsure}' : ''}',
            style: hint,
          ),
        ]);

    return SurveyScaffold(
      title: t('surveyMyResults'),
      body: SurveyList<MySurveyResults>(
        items: ref.watch(mySurveyResultsProvider),
        empty: t('surveyNoResults'),
        onRefresh: () async => ref.invalidate(mySurveyResultsProvider),
        builder: (survey) => [
          Text(survey.titleFor(lang), style: heading.copyWith(fontSize: 18)),
          if (survey.subject case final subject?)
            Text(subject, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: colors.text)),
          Text('${date.format(survey.startsOn)} – ${date.format(survey.endsOn)} · ${t('surveyForms')}: ${survey.forms}', style: hint),
          if (survey.isWithheld)
            PrimakovCard(child: Text(t('surveyWithheld'), style: hint))
          else
            PrimakovCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 16, children: [
                for (final item in survey.results) result(item),
              ]),
            ),
          for (final question in survey.openQuestions)
            PrimakovCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 12, children: [
                Text(question.textFor(lang), style: heading),
                for (final text in survey.comments[question.id]!) Text(text, style: TextStyle(fontSize: 14, height: 1.4, color: colors.text)),
              ]),
            ),
        ],
      ),
    );
  }
}
