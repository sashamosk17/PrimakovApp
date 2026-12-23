import { Grade } from "../../domain/entities/Grade";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { Result } from "../../shared/Result";
import {
  MAX_GRADE_PERIOD_LENGTH,
  MAX_GRADE_SUBJECT_LENGTH,
  MAX_GRADES_PER_IMPORT,
  MIN_STUDENT_NAME_LENGTH,
} from "../../domain/validation/gradeSchemas";
import { normalizeGroup, normalizeName, StudentMatch, StudentNameMatcher } from "./studentNameMatcher";
import { createGradeIdGenerator, schoolYearRange } from "./importedGradeId";
import { detectDelimiter, hasShiftedColumns, ParsedGrades, parseCsvLine, parseGradeTokens } from "./meshCsv";
import { gradeScopeKey } from "../../domain/services/gradeReplacement";
import { storageFailure } from "../../shared/storageFailure";

const MAX_ECHOED_LINE_LENGTH = 80;

/** Класс, прочитанный уверенно: «10А», «10-А», «10». */
const READABLE_GROUP = /^\d{1,2}\p{L}?$/u;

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
 * Тройка с ошибкой хотя бы в одной строке не меняется целиком, а если в строке не определены предмет или
 * период — не меняются все тройки ученика: иначе неверно прочитанная строка стёрла бы верные оценки.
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
      const blockedStudents = new Set<string>();
      const candidates = (match: StudentMatch) =>
        match.kind === "found" ? [match.studentId] : match.kind === "ambiguous" ? match.studentIds : [];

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

      const delimiter = detectDelimiter(lines[0]);

      for (let i = startIndex; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const columns = parseCsvLine(line, delimiter);
        const [rawClass, rawStudentName = "", rawSubject = "", rawGrades = ""] = columns;
        const rawPeriod = columns[4] || defaultPeriod;
        const group = normalizeGroup(rawClass);
        const match = matcher.match(rawClass, rawStudentName);

        // Короткую строку отбрасываем, только если класс точно другой: иначе её колонки могли сдвинуться
        if (classFilter && group !== groupFilter && (columns.length >= 4 || READABLE_GROUP.test(group))) {
          continue;
        }

        const unreadable = this.findUnreadable(line, columns, rawPeriod);
        if (unreadable) {
          errors.push(`Строка ${i + 1}: ${unreadable}`);
          candidates(match).forEach((id) => blockedStudents.add(id));
          continue;
        }
        if (rawStudentName.length < MIN_STUDENT_NAME_LENGTH) {
          errors.push(`Строка ${i + 1}: не указано ФИО ученика`);
          continue;
        }

        const parsed = parseGradeTokens(rawGrades);
        const error = rowError(parsed, match);
        if (error) {
          errors.push(`Строка ${i + 1}: ${error}`);
          candidates(match).forEach((id) => blockedScopes.add(gradeScopeKey(id, rawSubject, rawPeriod)));
          continue;
        }
        if ("error" in parsed || match.kind === "ambiguous") continue; // уже в errors, проверка для типов
        if (match.kind === "not_found") {
          const key = `${group}|${normalizeName(rawStudentName)}`;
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

      const isBlocked = (row: ImportRow) =>
        blockedStudents.has(row.studentId) ||
        blockedScopes.has(gradeScopeKey(row.studentId, row.subjectName, row.period));
      for (const { line } of rows.filter(isBlocked)) {
        errors.push(`Строка ${line}: не импортирована — ошибка в другой строке этого ученика`);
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

  /** Почему предмет или период строки не определены; undefined — определены. */
  private findUnreadable(line: string, columns: string[], period: string): string | undefined {
    if (columns.length < 4) {
      const echoed = line.length > MAX_ECHOED_LINE_LENGTH ? `${line.slice(0, MAX_ECHOED_LINE_LENGTH)}…` : line;
      return `недостаточно колонок (${echoed})`;
    }
    const subject = columns[2];
    if (!subject || subject.length > MAX_GRADE_SUBJECT_LENGTH) {
      return `предмет пустой или длиннее ${MAX_GRADE_SUBJECT_LENGTH} символов`;
    }
    if (period.length > MAX_GRADE_PERIOD_LENGTH) return `период длиннее ${MAX_GRADE_PERIOD_LENGTH} символов`;
    if (hasShiftedColumns(line, columns)) return "колонки сдвинуты — возьмите оценки в кавычки, период укажите как «1 триместр»";
    return undefined;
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

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^a-zа-я0-9]/gi, "-")
      .replace(/-+/g, "-");
  }
}
