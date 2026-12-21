import { Grade } from "../entities/Grade";
import { SubjectGradeSummary } from "../entities/SubjectGradeSummary";

export interface IGradeRepository {
  findByStudentAndPeriod(studentId: string, period?: string): Promise<Grade[]>;
  /** Добавляет оценки одной транзакцией; оценка с уже существующим id пропускается. Возвращает число добавленных. */
  saveBatch(grades: Grade[]): Promise<number>;
  getStudentSummary(studentId: string, period?: string): Promise<SubjectGradeSummary[]>;
}

