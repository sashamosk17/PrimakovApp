/// СОП: анонимная оценка преподавания (BE-295, BE-296).
String _local(String ru, String? en, String languageCode) => languageCode == 'en' ? en ?? ru : ru;

List<T> _list<T>(Object? json, T Function(Map<String, dynamic>) parse) =>
    [for (final item in json as List? ?? const []) parse(item as Map<String, dynamic>)];

class SurveyQuestion {
  const SurveyQuestion({required this.id, required this.isRating, required this.text, this.textEn});

  factory SurveyQuestion.fromJson(Map<String, dynamic> json) => SurveyQuestion(
        id: json['id'] as String,
        isRating: json['kind'] == 'RATING',
        text: json['text'] as String,
        textEn: json['textEn'] as String?,
      );

  final String id;
  final bool isRating;
  final String text;
  final String? textEn;

  String textFor(String languageCode) => _local(text, textEn, languageCode);
}

class SurveyTeacher {
  const SurveyTeacher({required this.id, required this.name, required this.subjects, required this.isCompleted});

  factory SurveyTeacher.fromJson(Map<String, dynamic> json) => SurveyTeacher(
        id: json['id'] as String,
        name: json['name'] as String,
        subjects: (json['subjects'] as List? ?? const []).cast<String>(),
        isCompleted: json['isCompleted'] as bool? ?? false,
      );

  final String id;
  final String name;
  final List<String> subjects;
  final bool isCompleted;
}

/// Открытый опрос: по анкете на каждого учителя класса или, если задан [subject], на одного выбранного.
class OpenSurvey {
  const OpenSurvey({
    required this.id, required this.title, this.titleEn, required this.endsOn, this.subject, required this.questions, required this.teachers,
  });

  factory OpenSurvey.fromJson(Map<String, dynamic> json) => OpenSurvey(
        id: json['id'] as String,
        title: json['title'] as String,
        titleEn: json['titleEn'] as String?,
        endsOn: DateTime.parse(json['endsOn'] as String),
        subject: json['subject'] as String?,
        questions: _list(json['questions'], SurveyQuestion.fromJson),
        teachers: _list(json['teachers'], SurveyTeacher.fromJson),
      );

  final String id;
  final String title;
  final String? titleEn;
  final DateTime endsOn;
  final String? subject;
  final List<SurveyQuestion> questions;
  final List<SurveyTeacher> teachers;

  String titleFor(String languageCode) => _local(title, titleEn, languageCode);
}

class SurveyQuestionResult {
  const SurveyQuestionResult({required this.question, required this.rated, required this.unsure, this.average});

  factory SurveyQuestionResult.fromJson(Map<String, dynamic> json) => SurveyQuestionResult(
        question: SurveyQuestion.fromJson(json),
        rated: json['rated'] as int,
        unsure: json['unsure'] as int,
        average: (json['average'] as num?)?.toDouble(),
      );

  final SurveyQuestion question;
  final int rated;
  final int unsure;

  /// null — оценок слишком мало, чтобы показать среднюю.
  final double? average;
}

/// Результаты учителя по одному опросу.
class MySurveyResults {
  const MySurveyResults({
    required this.id, required this.title, this.titleEn, this.subject, required this.startsOn, required this.endsOn, required this.forms,
    required this.isWithheld, required this.results, required this.openQuestions, required this.comments,
  });

  factory MySurveyResults.fromJson(Map<String, dynamic> json) {
    final mine = (json['teachers'] as List).first as Map<String, dynamic>;
    final comments = <String, List<String>>{};
    for (final comment in mine['comments'] as List) {
      comments.putIfAbsent(comment['questionId'] as String, () => []).add(comment['text'] as String);
    }
    return MySurveyResults(
      id: json['id'] as String,
      title: json['title'] as String,
      titleEn: json['titleEn'] as String?,
      subject: json['subject'] as String?,
      startsOn: DateTime.parse(json['startsOn'] as String),
      endsOn: DateTime.parse(json['endsOn'] as String),
      forms: mine['forms'] as int,
      isWithheld: mine['isWithheld'] as bool,
      results: _list(mine['questions'], SurveyQuestionResult.fromJson),
      openQuestions: _list(json['questions'], SurveyQuestion.fromJson).where((q) => comments.containsKey(q.id)).toList(),
      comments: comments,
    );
  }

  final String id;
  final String title;
  final String? titleEn;

  /// null — опрос обо всех предметах учителя.
  final String? subject;
  final DateTime startsOn;
  final DateTime endsOn;
  final int forms;

  /// Анкет меньше пяти: сервер отдаёт только их число.
  final bool isWithheld;
  final List<SurveyQuestionResult> results;
  final List<SurveyQuestion> openQuestions;

  /// Тексты по id вопроса.
  final Map<String, List<String>> comments;

  String titleFor(String languageCode) => _local(title, titleEn, languageCode);
}
