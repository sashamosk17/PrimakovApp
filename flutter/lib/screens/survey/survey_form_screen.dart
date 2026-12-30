import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/app_localizations.dart';
import '../../models/survey.dart';
import '../../providers/survey_provider.dart';
import '../../widgets/custom_button.dart';
import '../../widgets/primakov_card.dart';
import 'survey_scaffold.dart';

/// Анкета об одном учителе. Отправляется один раз, изменить её нельзя.
class SurveyFormScreen extends ConsumerStatefulWidget {
  const SurveyFormScreen({super.key, required this.survey, required this.teacher});

  final OpenSurvey survey;
  final SurveyTeacher teacher;

  @override
  ConsumerState<SurveyFormScreen> createState() => _SurveyFormScreenState();
}

class _SurveyFormScreenState extends ConsumerState<SurveyFormScreen> {
  /// Значение null — «затрудняюсь ответить»; нет ключа — ещё не отвечено.
  Map<String, int?> _ratings = const {};
  late final _comments = {
    for (final question in widget.survey.questions)
      if (!question.isRating) question.id: TextEditingController(),
  };
  bool _isSending = false;

  @override
  void dispose() {
    for (final controller in _comments.values) {
      controller.dispose();
    }
    super.dispose();
  }

  String _text(String key) => AppLocalizations.of(context).translate(key);

  Future<void> _submit() async {
    final messenger = ScaffoldMessenger.of(context);
    void show(String key) => messenger.showSnackBar(SnackBar(content: Text(_text(key))));
    if (widget.survey.questions.any((q) => q.isRating && !_ratings.containsKey(q.id))) {
      return show('surveyIncomplete');
    }
    setState(() => _isSending = true);
    try {
      await ref.read(surveyServiceProvider).submit(
        surveyId: widget.survey.id,
        teacherId: widget.teacher.id,
        ratings: _ratings,
        comments: _comments.map((id, controller) => MapEntry(id, controller.text)),
      );
      if (!mounted) return;
      show('surveyThanks');
      _close();
    } on DioException catch (error) {
      if (!mounted) return;
      // Анкета уже отправлена или опрос закончился: здесь делать больше нечего
      if (error.response?.statusCode == 409) {
        show('surveyClosedOrSent');
        return _close();
      }
      setState(() => _isSending = false);
      show('surveyFailed');
    }
  }

  void _close() {
    ref.invalidate(openSurveysProvider);
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final colors = SurveyColors.of(context);
    final lang = Localizations.localeOf(context).languageCode;
    final hint = TextStyle(fontSize: 13, color: colors.secondary);
    return SurveyScaffold(
      title: _text('surveyTitle'),
      body: SurveyColumn(children: [
        PrimakovCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 4, children: [
            Text(_text('surveyAbout'), style: hint),
            Text(widget.teacher.name,
                style: TextStyle(fontFamily: 'Manrope', fontSize: 20, fontWeight: FontWeight.w700, color: colors.text)),
            Text(widget.teacher.subjects.join(', '),
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: colors.text)),
          ]),
        ),
        Text(_text('surveyAnonymous'), style: hint),
        Text(_text('surveyScale'), style: hint),
        for (final question in widget.survey.questions)
          PrimakovCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 12, children: [
              Text(question.textFor(lang),
                  style: TextStyle(fontFamily: 'Manrope', fontSize: 15, fontWeight: FontWeight.w700, color: colors.text)),
              if (question.isRating) _scale(question) else _comment(question, lang),
            ]),
          ),
        Text(_text('surveyFinal'), style: hint),
        CustomButton(text: _text('surveySend'), isLoading: _isSending, onPressed: _submit),
      ]),
    );
  }

  Widget _scale(SurveyQuestion question) {
    Widget option(String label, int? value) => _Option(
          label: label,
          isSelected: _ratings.containsKey(question.id) && _ratings[question.id] == value,
          onTap: _isSending ? null : () => setState(() => _ratings = {..._ratings, question.id: value}),
        );
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 8, children: [
      Row(spacing: 8, children: [for (var value = 1; value <= 5; value++) Expanded(child: option('$value', value))]),
      option(_text('surveyUnsure'), null),
    ]);
  }

  Widget _comment(SurveyQuestion question, String lang) => TextField(
        controller: _comments[question.id],
        enabled: !_isSending,
        minLines: 2,
        maxLines: 6,
        maxLength: 2000,
        decoration: InputDecoration(
          labelText: _text('surveyOptional'),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
        ),
      );
}

class _Option extends StatelessWidget {
  const _Option({required this.label, required this.isSelected, required this.onTap});

  final String label;
  final bool isSelected;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = SurveyColors.of(context);
    return Semantics(
      button: true,
      selected: isSelected,
      child: Material(
        color: isSelected ? colors.primary : colors.button,
        borderRadius: BorderRadius.circular(14),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(14),
          child: Container(
            constraints: const BoxConstraints(minHeight: 48),
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
            child: Text(label,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: isSelected ? colors.onPrimary : colors.text)),
          ),
        ),
      ),
    );
  }
}
