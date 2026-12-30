export type Role = "STUDENT" | "TEACHER" | "STAFF" | "ADMIN" | "SUPERADMIN";

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  role: Role;
  isActive: boolean;
  avatarUrl?: string;
  /** Список отдаёт только признак, картинка — GET /users/:id/avatar (BE-254). */
  hasAvatar?: boolean;
  /** Живёт в пансионе; бывает только у ученика (BE-259). */
  isBoarding?: boolean;
  groupName?: string;
  birthDate?: string;
  phone?: string;
  telegram?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LessonProfileDTO {
  id: string;
  subject: string;
  teacherId: string;
  teacherName?: string;
  startTime: string;
  endTime: string;
  room: string;
  floor: number;
  hasHomework: boolean;
  homeworkDescription?: string;
}

export interface UserProfileDTO {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  avatarUrl?: string;
  groupName?: string;
  birthDate?: string;
  phone?: string;
  telegram?: string;
  vkId?: string;
  createdAt: string;
  updatedAt: string;
  todayLessons: LessonProfileDTO[];
}

/** null — данных нет, 0 — настоящий ноль (BE-250). */
export interface DashboardMetrics {
  totalStudents: number;
  totalTeachers: number;
  totalAdmins: number;
  activeRequests: number;
  csiIndex: number | null;
  attendanceRate: number | null;
  // Product Health & Operational Metrics
  dauCount?: number | null;
  dauPercentage?: number | null;
  slaComplianceRate?: number | null;
  urgentRequestsCount?: number;
  meshSyncStatus?: "SYNCED" | "PENDING" | "ERROR" | null;
  meshLastSyncTime?: string | null;
  apiLatencyMs?: number | null;
  systemUptime?: string | null;
  canteenOrdersToday?: number | null;
  scheduleCoverageRate?: number | null;
  boardingPresentRate?: number | null;
}

/** Откуда взят показатель; available: false — данные не собираются или их ещё нет. */
export type MetricSources = Record<string, { available: boolean; source: string | null; period: string | null }>;

export interface SchoolStatistics {
  options: { groups: string[]; subjects: string[] };
  requests: {
    open: number;
    overdue: number;
    created: number;
    completed: number;
    averageHours: number | null;
    byType: { type: string; count: number }[];
    byWeek: { weekStart: string; created: number; completed: number }[];
  };
  students: {
    total: number;
    active: number;
    byDay: { day: string; count: number }[];
    /** null — заходы ещё не записывались. */
    collectedSince: string | null;
  };
  teachers: { teacherId: string; teacherName: string; activeDays: number; lessons: number; withHomework: number }[];
}

export interface ActivityPoint {
  day: string;
  count: number;
}

export interface ServiceRequest {
  id: string;
  type: "IT" | "MAINTENANCE" | "CLEANING" | "OTHER";
  title: string;
  description: string;
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  creatorId: string;
  assigneeId?: string;
  creatorName?: string;
  assigneeName?: string;
  roomId?: string;
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export interface TeacherRating {
  id: string;
  teacherId: string;
  teacherName?: string;
  userId: string;
  userName?: string;
  value: number;
  comment: string;
  status?: "APPROVED" | "HIDDEN" | "PENDING";
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  category: string;
  publishedAt: string;
  imageUrl?: string;
  titleEn?: string | null;
  contentEn?: string | null;
  /** Оба списка пусты — видят все. */
  audienceRoles?: string[];
  audienceClasses?: string[];
  expiresOn?: string | null;
  /** Считает сервер: срок прошёл, в приложении не показывается. */
  expired?: boolean;
}

export interface Subject {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherAssignment {
  teacherId: string;
  subjectId: string;
  createdAt: string;
  teacherName?: string;
  subjectName?: string;
}

export type LessonType = "CLASS" | "SUBGROUP" | "PROFILE" | "INDIVIDUAL";

export interface Lesson {
  id: string;
  subject: string;
  teacherId: string;
  teacherName?: string;
  startTime: string;
  endTime: string;
  room: string;
  floor?: number;
  building?: string;
  hasHomework?: boolean;
  homeworkDescription?: string;
  lessonType?: LessonType;
  subgroupName?: string;
  studentId?: string;
  studentName?: string;
}

/** Ответ PATCH /admin/schedules/lessons/:id/homework; deadlines: null — ДЗ сохранено, дедлайны нет (BE-256). */
export interface HomeworkUpdate {
  id: string;
  hasHomework: boolean;
  homeworkDescription: string | null;
  deadlines: { created: number; updated: number; removed: number } | null;
}

export interface Schedule {
  id: string;
  groupId: string;
  date: string;
  lessons: Lesson[];
  createdAt: string;
  updatedAt: string;
}

export type MealType = "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK";

/** Блюдо общего списка столовой; null — не указано. */
export interface Dish {
  id: string;
  name: string;
  nameEn: string | null;
  description: string | null;
  descriptionEn: string | null;
  category: string | null;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  weight: number | null;
  price: number | null;
  imageUrl: string | null;
  isVegetarian: boolean;
  isVegan: boolean;
  allergens: string[];
}
export type DishInput = Omit<Dish, "id">;

/** Место блюда в неделе: 1 — понедельник. */
export interface PlanItem {
  day: number;
  mealType: MealType;
  dishId: string;
}

export interface MenuPreset {
  id: string;
  name: string;
  items: PlanItem[];
}

export interface CanteenWeek {
  /** Понедельник, YYYY-MM-DD. */
  weekStart: string;
  presetId: string | null;
  isCustomized: boolean;
  items: { day: number; mealType: MealType; dishId: string | null; name: string; nameEn: string | null }[];
}

export interface StoryLike {
  userId: string;
  firstName: string;
  lastName: string;
  role: string;
  groupName?: string;
  likedAt: string;
}

export interface Story {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
  videoUrl?: string;
  musicUrl?: string;
  viewed: boolean;
  viewCount?: number;
  likeCount?: number;
  createdAt: string;
  expiresAt: string;
  viewedBy?: string[];
  linkUrl?: string;
  linkText?: string;
}

/** Цитата «Мысли дня» (BE-270). */
export interface Quote {
  id: string;
  text: string;
  textEn: string | null;
  author: string | null;
  authorEn: string | null;
  createdAt: string;
}

export interface HouseStanding {
  house: string;
  totalPoints: number;
  rank: number;
}

export interface HouseTransaction {
  id: string;
  house: string;
  points: number;
  category: string;
  reason: string;
  awardedBy: string;
  studentId?: string;
  createdAt: string;
}

export interface BoardingRosterItem {
  studentId: string;
  studentName: string;
  groupName: string;
  roomNumber?: string;
  status: string;
  lastCheckInTime?: string;
  hasActiveLeave: boolean;
  transportType?: string;
  /** Последняя отметка «уехал / не уехал» за сегодня; нет — не отмечали. */
  departure?: { departed: boolean; markedAt: string; markedByName: string | null };
}

export interface BoardingDeparture {
  id: string;
  studentId: string;
  studentName: string;
  groupName: string;
  departed: boolean;
  markedByName: string | null;
  markedAt: string;
}

export interface WeekendLeaveRequest {
  id: string;
  studentId: string;
  studentName?: string;
  departureDate: string;
  returnDate: string;
  transportType: string;
  status: string;
  guardianConfirmed: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string | null;
  userEmail?: string;
  userName?: string;
  action: string;
  entity: string;
  entityId?: string;
  details?: Record<string, any>;
  ipAddress?: string;
  createdAt: string;
  /** Действие, объект и изменения словами — готовит сервер на языке запроса. */
  actionText: string;
  objectText: string;
  changesText: string;
}

export interface SurveyQuestionInput {
  kind: "RATING" | "TEXT";
  text: string;
  textEn: string | null;
}
export type SurveyQuestion = SurveyQuestionInput & { id: string };
/** Вопрос пула; isDefault — входит в заготовку нового опроса. */
export type BankQuestionInput = SurveyQuestionInput & { isDefault: boolean };
export type BankQuestion = BankQuestionInput & { id: string };

/** Из расписания: предметы преподавателя и классы, где он их ведёт. */
export interface SurveyTeacherOption {
  id: string;
  name: string;
  subjects: { name: string; groups: string[] }[];
}
export interface SurveyOptions {
  teachers: SurveyTeacherOption[];
  groups: { name: string; students: number }[];
}

export interface SurveyInput {
  title: string;
  titleEn: string | null;
  /** Первый и последний день по Москве, YYYY-MM-DD. */
  startsOn: string;
  endsOn: string;
  /** null — анкета на каждого преподавателя класса. */
  teacherId: string | null;
  subject: string | null;
  /** Классы, которым виден опрос; пусто — всем. */
  groups: string[];
  questions: SurveyQuestionInput[];
}

export interface Survey extends Omit<SurveyInput, "questions"> {
  id: string;
  teacherName: string | null;
  status: "SCHEDULED" | "OPEN" | "CLOSED";
  publishedAt: string | null;
  /** Сколько анкет заполнено. */
  forms: number;
  questions: SurveyQuestion[];
}

export interface TeacherSurveyResults {
  teacherId: string;
  teacherName: string;
  forms: number;
  /** Анкет меньше пяти: сервер отдаёт только их число. */
  isWithheld: boolean;
  /** average: null — оценок меньше пяти. */
  questions: (Omit<SurveyQuestion, "kind"> & { rated: number; unsure: number; average: number | null })[];
  comments: { id: string; questionId: string; text: string; isHidden: boolean }[];
}

export type SurveyResults = Pick<Survey, "id" | "title" | "titleEn" | "startsOn" | "endsOn" | "publishedAt" | "questions" | "teacherName" | "subject" | "groups"> & {
  teachers: TeacherSurveyResults[];
};
