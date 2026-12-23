import { Grade } from "../entities/Grade";
import { SubjectGradeSummary } from "../entities/SubjectGradeSummary";
import { GradeDateRange } from "../services/gradeReplacement";

export interface IGradeRepository {
  findByStudentAndPeriod(studentId: string, period?: string): Promise<Grade[]>;
  /** Добавляет оценки одной транзакцией; оценка с уже существующим id пропускается. Возвращает число добавленных. */
  saveBatch(grades: Grade[]): Promise<number>;
  /**
   * Одной транзакцией оставляет в тройках «ученик, предмет, период» из `grades` только эти оценки (BE-204).
   * Совпавшие сохраняют id и дату; тройки не из `grades` и оценки с датой вне `range` не меняются.
   * Параллельные вызовы по одному ученику идут по очереди.
   */
  replaceImported(grades: Grade[], range: GradeDateRange): Promise<{ addedCount: number; removedCount: number }>;
  getStudentSummary(studentId: string, period?: string): Promise<SubjectGradeSummary[]>;
}

