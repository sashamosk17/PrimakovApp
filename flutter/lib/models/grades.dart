// BLOCK 1: Academic Grades & GPA Simulator Models
// ==========================================

class GradeItem {
  final String id;
  final String studentId;
  final String subjectId;
  final String subjectName;
  final int value;
  final double weight;
  final String date;
  final String period;
  final String? topic;

  GradeItem({
    required this.id,
    required this.studentId,
    required this.subjectId,
    required this.subjectName,
    required this.value,
    this.weight = 1.0,
    required this.date,
    this.period = "1 триместр",
    this.topic,
  });

  factory GradeItem.fromJson(Map<String, dynamic> json) {
    return GradeItem(
      id: json['id'] as String? ?? '',
      studentId: json['studentId'] as String? ?? '',
      subjectId: json['subjectId'] as String? ?? '',
      subjectName: json['subjectName'] as String? ?? '',
      value: (json['value'] as num?)?.toInt() ?? 5,
      weight: (json['weight'] as num?)?.toDouble() ?? 1.0,
      date: json['date'] as String? ?? DateTime.now().toIso8601String(),
      period: json['period'] as String? ?? '1 триместр',
      topic: json['topic'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'studentId': studentId,
    'subjectId': subjectId,
    'subjectName': subjectName,
    'value': value,
    'weight': weight,
    'date': date,
    'period': period,
    'topic': topic,
  };
}

class SubjectGradeSummary {
  final String subjectName;
  final List<GradeItem> grades;
  final double averageScore;
  final int? periodMark;

  SubjectGradeSummary({
    required this.subjectName,
    required this.grades,
    required this.averageScore,
    this.periodMark,
  });

  factory SubjectGradeSummary.fromJson(Map<String, dynamic> json) {
    final gradesRaw = json['grades'] as List<dynamic>? ?? [];
    final parsedGrades = gradesRaw
        .map((e) => GradeItem.fromJson(e as Map<String, dynamic>))
        .toList();

    return SubjectGradeSummary(
      subjectName: json['subjectName'] as String? ?? '',
      grades: parsedGrades,
      averageScore: (json['averageScore'] as num?)?.toDouble() ?? 0.0,
      periodMark: (json['periodMark'] as num?)?.toInt(),
    );
  }

  Map<String, dynamic> toJson() => {
    'subjectName': subjectName,
    'grades': grades.map((g) => g.toJson()).toList(),
    'averageScore': averageScore,
    'periodMark': periodMark,
  };
}

class HypotheticalGrade {
  final int value;
  final double weight;
  final String label;

  HypotheticalGrade({
    required this.value,
    required this.weight,
    required this.label,
  });
}

class GpaSimulator {
  final SubjectGradeSummary summary;
  final List<HypotheticalGrade> hypotheticalGrades = [];

  GpaSimulator({required this.summary});

  double get currentScore => summary.averageScore;

  void addHypotheticalGrade({
    required int value,
    required double weight,
    String? label,
  }) {
    hypotheticalGrades.add(
      HypotheticalGrade(
        value: value,
        weight: weight,
        label: label ?? '+$value (вес ${weight == 1.0 ? "1" : weight})',
      ),
    );
  }

  void removeHypotheticalGrade(int index) {
    if (index >= 0 && index < hypotheticalGrades.length) {
      hypotheticalGrades.removeAt(index);
    }
  }

  void reset() {
    hypotheticalGrades.clear();
  }

  double get simulatedScore {
    double totalWeighted = 0;
    double totalWeight = 0;

    for (final g in summary.grades) {
      totalWeighted += g.value * g.weight;
      totalWeight += g.weight;
    }

    for (final h in hypotheticalGrades) {
      totalWeighted += h.value * h.weight;
      totalWeight += h.weight;
    }

    if (totalWeight == 0) return 0.0;
    final avg = totalWeighted / totalWeight;
    return (avg * 100).round() / 100.0;
  }

  /// Итоговая оценка: балл округляется, как на сервере. Без оценок — null.
  int? get projectedMark {
    if (summary.grades.isEmpty && hypotheticalGrades.isEmpty) return null;
    return simulatedScore.round();
  }

  bool willAchieveTarget(double target) {
    return simulatedScore >= target;
  }
}
