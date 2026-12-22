import { Grade } from "../../../domain/entities/Grade";
import { SubjectGradeSummary } from "../../../domain/entities/SubjectGradeSummary";
import { IGradeRepository } from "../../../domain/repositories/IGradeRepository";
import { matchesGradePeriod } from "../gradePeriodFilter";

export class MockGradeRepository implements IGradeRepository {
  private grades: Grade[] = [];

  async findByStudentAndPeriod(studentId: string, period?: string): Promise<Grade[]> {
    const found = this.grades.filter(
      (g) => g.studentId === studentId && matchesGradePeriod(g.period, period)
    );
    // Как в Postgres: `date DESC`.
    return found.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }

  async saveBatch(grades: Grade[]): Promise<number> {
    const before = this.grades.length;
    for (const grade of grades) {
      if (!this.grades.some((g) => g.id === grade.id)) this.grades.push(grade);
    }
    return this.grades.length - before;
  }

  async getStudentSummary(studentId: string, period?: string): Promise<SubjectGradeSummary[]> {
    const studentGrades = await this.findByStudentAndPeriod(studentId, period);

    const grouped = new Map<string, Grade[]>();
    for (const grade of studentGrades) {
      const current = grouped.get(grade.subjectName) || [];
      current.push(grade);
      grouped.set(grade.subjectName, current);
    }

    const summaries: SubjectGradeSummary[] = [];
    for (const [subjectName, list] of grouped.entries()) {
      summaries.push(new SubjectGradeSummary(subjectName, list));
    }

    return summaries;
  }

  // Helper for tests
  clear(): void {
    this.grades = [];
  }
}

