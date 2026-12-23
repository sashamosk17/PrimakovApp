import { Subject } from "../entities/Subject";
import { Result } from "../../shared/Result";

/** Предмет с таким именем (без учёта регистра) уже есть. */
export const SUBJECT_EXISTS = "Subject with this name already exists";
/** Предмета с таким id нет. */
export const SUBJECT_NOT_FOUND = "Subject not found";
/** Назначение ссылается на несуществующего учителя или предмет. */
export const ASSIGNMENT_TARGET_NOT_FOUND = "Teacher or subject not found";
/** Такого назначения учителя на предмет нет. */
export const TEACHER_ASSIGNMENT_NOT_FOUND = "Teacher assignment not found";

export interface TeacherAssignment {
  teacherId: string;
  subjectId: string;
  createdAt: Date;
  teacherName?: string;
  subjectName?: string;
}

export interface ISubjectRepository {
  findAll(): Promise<Result<Subject[]>>;
  /** Сбой хранилища — исключение, а не undefined. */
  findById(id: string): Promise<Subject | undefined>;
  /** Сбой хранилища — исключение, а не undefined. */
  findByName(name: string): Promise<Subject | undefined>;
  /** Имя занято — Result.fail(SUBJECT_EXISTS). */
  create(subject: Subject): Promise<Result<Subject>>;
  /** Предмета нет — Result.fail(SUBJECT_NOT_FOUND). */
  delete(id: string): Promise<Result<void>>;

  getTeacherSubjects(teacherId: string): Promise<Result<Subject[]>>;
  /** Нет учителя или предмета — Result.fail(ASSIGNMENT_TARGET_NOT_FOUND). */
  assignTeacherSubject(teacherId: string, subjectId: string): Promise<Result<void>>;
  /** Назначения нет — Result.fail(TEACHER_ASSIGNMENT_NOT_FOUND). */
  removeTeacherSubject(teacherId: string, subjectId: string): Promise<Result<void>>;
  getAllAssignments(): Promise<Result<TeacherAssignment[]>>;
}

