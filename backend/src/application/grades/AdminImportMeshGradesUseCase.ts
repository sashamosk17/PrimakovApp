import { Grade } from "../../domain/entities/Grade";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import {
  MAX_GRADE_PERIOD_LENGTH,
  MAX_GRADE_SUBJECT_LENGTH,
  MAX_GRADE_WEIGHT,
  MAX_GRADES_PER_IMPORT,
  MAX_GRADES_PER_ROW,
  MIN_GRADE_WEIGHT,
  MIN_STUDENT_NAME_LENGTH,
} from "../../domain/validation/gradeSchemas";
import { normalizeGroup, normalizeName, StudentMatch, StudentNameMatcher } from "./studentNameMatcher";
import { createGradeIdGenerator, schoolYearRange } from "./importedGradeId";
import { gradeScopeKey } from "../../domain/services/gradeReplacement";
import { storageFailure } from "../../shared/storageFailure";

const GRADE_TOKEN = /([2-5])(?:\(([0-9.]+)\))?/g;
const MAX_ECHOED_LINE_LENGTH = 80;

type ParsedGrades = { grades: { value: number; weight: number }[] } | { error: string };

/** Оценки строки: "5(1) 4(1.5) 5(2)", "5 4 5" или "5(2), 4(1)". Вес — конечный, в [MIN_GRADE_WEIGHT; MAX_GRADE_WEIGHT]. */
function parseGradeTokens(rawGrades: string): ParsedGrades {
  const matches = Array.from(rawGrades.matchAll(GRADE_TOKEN));
  if (matches.length > MAX_GRADES_PER_ROW) {
    return { error: `больше ${MAX_GRADES_PER_ROW} оценок` };
  }
  const grades = [];
  for (const m of matches) {
    const weight = m[2] ? parseFloat(m[2]) : 1.0;
    if (!Number.isFinite(weight) || weight < MIN_GRADE_WEIGHT || weight > MAX_GRADE_WEIGHT) {
      return { error: `вес «${m[2]}» вне диапазона [${MIN_GRADE_WEIGHT}; ${MAX_GRADE_WEIGHT}]` };
    }
    grades.push({ value: parseInt(m[1], 10), weight });
  }
  return { grades };
}

/** Строка ведомости, прошедшая проверку. */
interface ImportRow {
  line: number;
  studentId: string;
  subjectName: string;
  period: string;
  grades: { value: number; weight: number }[];
}

/** Почему строку нельзя импортировать; ненайденный ученик ошибкой не считается. */
function rowError(parsed: ParsedGrades, match: StudentMatch): string | undefined {
  if ("error" in parsed) return parsed.error;
  if (match.kind === "ambiguous") return "ФИО подходит нескольким ученикам класса, оценки не импортированы";
  if (match.kind === "found" && parsed.grades.length === 0) return "оценок нет, сохранённые оценки не изменены";
  return undefined;
}

export interface AdminImportMeshGradesRequest {
  csvData: string;
  defaultPeriod?: string;
  classFilter?: string;
}

export interface AdminImportMeshGradesResponse {
  /** Добавлено новых оценок. */
  importedGradesCount: number;
  /** Уже были импортированы раньше — повторно не добавлены (BE-148). */
  skippedGradesCount: number;
  /** Удалено: были сохранены, но в ведомости их больше нет (BE-204). */
  removedGradesCount: number;
  matchedStudentsCount: number;
  unmatchedStudents: string[];
  errors: string[];
}

/**
 * Ведомость заменяет оценки троек «ученик, предмет, период», которые в ней есть (BE-204).
 * Тройка с ошибкой хотя бы в одной строке не меняется целиком, чтобы не потерять оценки.
 */
export class AdminImportMeshGradesUseCase {
  constructor(
    private readonly gradeRepository: IGradeRepository,
    private readonly userRepository: IUserRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async execute(
    request: AdminImportMeshGradesRequest
  ): Promise<Result<AdminImportMeshGradesResponse>> {
    try {
      const { csvData, defaultPeriod = "1 триместр", classFilter } = request;

      if (!csvData || !csvData.trim()) {
        return Result.fail("CSV data cannot be empty");
      }

      const studentsResult = await this.userRepository.findByRole("STUDENT");
      if (studentsResult.isFailure) {
        return storageFailure("[AdminImportMeshGrades] failed to load students", studentsResult.error);
      }
      const matcher = new StudentNameMatcher(studentsResult.value);

      const lines = csvData.trim().split(/\r?\n/);
      if (lines.length === 0) {
        return Result.fail("CSV contains no lines");
      }

      // Фильтр из одних разделителей не равен отсутствующему: иначе импортировались бы все классы.
      const groupFilter = normalizeGroup(classFilter);
      const matchedStudentIds = new Set<string>();
      // Ключ — нормализованные класс и ФИО, значение — первое написание из файла (BE-221)
      const unmatchedByKey = new Map<string, string>();
      const errors: string[] = [];
      const rows: ImportRow[] = [];
      let gradesCount = 0;
      const blockedScopes = new Set<string>();
      const blockScopes = (match: StudentMatch, subjectName: string, period: string) => {
        const studentIds = match.kind === "found" ? [match.studentId] : match.kind === "ambiguous" ? match.studentIds : [];
        studentIds.forEach((id) => blockedScopes.add(gradeScopeKey(id, subjectName, period)));
      };

      // Check if line 0 is a header row
      let startIndex = 0;
      const firstLineLower = lines[0].toLowerCase();
      if (
        firstLineLower.includes("класс") ||
        firstLineLower.includes("ученик") ||
        firstLineLower.includes("фио") ||
        firstLineLower.includes("предмет")
      ) {
        startIndex = 1;
      }

      for (let i = startIndex; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        // Parse CSV line taking quotes into account
        const columns = this.parseCsvLine(line);
        if (columns.length < 4) {
          const echoed = line.length > MAX_ECHOED_LINE_LENGTH ? `${line.slice(0, MAX_ECHOED_LINE_LENGTH)}…` : line;
          errors.push(`Строка ${i + 1}: недостаточно колонок (${echoed})`);
          if (columns.length === 3) blockScopes(matcher.match(columns[0], columns[1]), columns[2], defaultPeriod);
          continue;
        }

        const rawClass = columns[0].trim();
        const rawStudentName = columns[1].trim();
        const rawSubject = columns[2].trim();
        const rawGrades = columns[3].trim();
        const rawPeriod = (columns[4] ? columns[4].trim() : "") || defaultPeriod;

        if (classFilter && normalizeGroup(rawClass) !== groupFilter) {
          continue;
        }

        if (!rawSubject || rawSubject.length > MAX_GRADE_SUBJECT_LENGTH) {
          errors.push(`Строка ${i + 1}: предмет пустой или длиннее ${MAX_GRADE_SUBJECT_LENGTH} символов`);
          continue;
        }
        if (rawPeriod.length > MAX_GRADE_PERIOD_LENGTH) {
          errors.push(`Строка ${i + 1}: период длиннее ${MAX_GRADE_PERIOD_LENGTH} символов`);
          continue;
        }
        if (rawStudentName.length < MIN_STUDENT_NAME_LENGTH) {
          errors.push(`Строка ${i + 1}: не указано ФИО ученика`);
          continue;
        }

        const parsed = parseGradeTokens(rawGrades);
        const match = matcher.match(rawClass, rawStudentName);
        const error = rowError(parsed, match);
        if (error) {
          errors.push(`Строка ${i + 1}: ${error}`);
          blockScopes(match, rawSubject, rawPeriod);
          continue;
        }
        if ("error" in parsed || match.kind === "ambiguous") continue; // уже в errors, проверка для типов
        if (match.kind === "not_found") {
          const key = `${normalizeGroup(rawClass)}|${normalizeName(rawStudentName)}`;
          if (!unmatchedByKey.has(key)) unmatchedByKey.set(key, `${rawClass} - ${rawStudentName}`);
          continue;
        }

        matchedStudentIds.add(match.studentId);

        gradesCount += parsed.grades.length;
        if (gradesCount > MAX_GRADES_PER_IMPORT) {
          return Result.fail(`Импорт содержит больше ${MAX_GRADES_PER_IMPORT} оценок — разбейте файл`);
        }

        rows.push({
          line: i + 1,
          studentId: match.studentId,
          subjectName: rawSubject,
          period: rawPeriod,
          grades: parsed.grades,
        });
      }

      const isBlocked = (row: ImportRow) => blockedScopes.has(gradeScopeKey(row.studentId, row.subjectName, row.period));
      for (const { line } of rows.filter(isBlocked)) {
        errors.push(`Строка ${line}: не импортирована — ошибка в другой строке того же ученика, предмета и периода`);
      }

      const importedAt = this.now();
      const gradesToSave = this.toGrades(rows.filter((row) => !isBlocked(row)), importedAt);
      const { addedCount, removedCount } = await this.gradeRepository.replaceImported(
        gradesToSave,
        schoolYearRange(importedAt)
      );

      return Result.ok<AdminImportMeshGradesResponse>({
        importedGradesCount: addedCount,
        skippedGradesCount: gradesToSave.length - addedCount,
        removedGradesCount: removedCount,
        matchedStudentsCount: matchedStudentIds.size,
        unmatchedStudents: Array.from(unmatchedByKey.values()),
        errors,
      });
    } catch (err: unknown) {
      // Текст ошибки БД клиенту не отдаём — только в серверный лог.
      return storageFailure("[AdminImportMeshGrades] import failed", err);
    }
  }

  private toGrades(rows: ImportRow[], importedAt: Date): Grade[] {
    const nextGradeId = createGradeIdGenerator(importedAt);
    return rows.flatMap(({ studentId, subjectName, period, grades }) =>
      grades.map(
        ({ value, weight }) =>
          new Grade(
            nextGradeId({ studentId, subjectName, period, value, weight }),
            studentId,
            this.slugify(subjectName),
            subjectName,
            value,
            weight,
            importedAt.toISOString(),
            period
          )
      )
    );
  }

  private parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = "";
    let inQuotes = false;
    const delimiter = line.includes(";") && !line.includes(",") ? ";" : ",";

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        result.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  }

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^a-zа-я0-9]/gi, "-")
      .replace(/-+/g, "-");
  }
}
