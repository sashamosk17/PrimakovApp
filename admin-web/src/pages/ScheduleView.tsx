import { HomeworkModal } from "../components/HomeworkModal";
import { Icon } from "../components/ui/Icon";
import React, { useId, useState, useMemo, useCallback } from "react";
import type { HomeworkUpdate, Schedule, Lesson, Subject, User, TeacherAssignment, LessonType } from "../types";
import { useLanguage } from "../context/LanguageContext";

export interface ScheduleViewProps {
  schedules: Schedule[];
  subjects: Subject[];
  teachers: User[];
  allUsers?: User[];
  assignments: TeacherAssignment[];
  onSubstituteTeacher: (scheduleId: string, lessonId: string, newTeacherId: string, comment?: string) => Promise<void>;
  onAddLesson: (lessonData: {
    scheduleId: string;
    subject: string;
    teacherId: string;
    startTime: string;
    endTime: string;
    roomNumber: string;
    floor?: number;
    homeworkDescription?: string;
    lessonType?: LessonType;
    subgroupName?: string;
    studentId?: string;
  }) => Promise<void>;
  onUpdateHomework: (lessonId: string, homework: string | null) => Promise<HomeworkUpdate>;
  onDeleteLesson?: (scheduleId: string, lessonId: string) => Promise<void>;
  onCreateSchedule?: (groupId: string, date: string) => Promise<any>;
  onCreateSubject: (name: string, description?: string) => Promise<void>;
  onDeleteSubject: (id: string) => Promise<void>;
  onAssignTeacher: (teacherId: string, subjectId: string) => Promise<void>;
  onRemoveAssignment: (teacherId: string, subjectId: string) => Promise<void>;
  onTriggerPushAlerts: () => Promise<{ sentCount: number; checkedCount: number }>;
  onOpenImportMeshModal?: () => void;
}

export interface ClassDefinition {
  id: string;
  name: string;
  stage: "PRIMARY" | "MIDDLE" | "HIGH";
  specialization?: string;
}

// Эталонный перечень классов гимназии им. Е.М. Примакова (1–11 параллели)
export const ALL_GYMNASIUM_CLASSES: ClassDefinition[] = [
  // Начальная школа (1–4 классы)
  { id: "1-А", name: "1-А", stage: "PRIMARY" },
  { id: "1-Б", name: "1-Б", stage: "PRIMARY" },
  { id: "2-А", name: "2-А", stage: "PRIMARY" },
  { id: "2-Б", name: "2-Б", stage: "PRIMARY" },
  { id: "3-А", name: "3-А", stage: "PRIMARY" },
  { id: "3-Б", name: "3-Б", stage: "PRIMARY" },
  { id: "4-А", name: "4-А", stage: "PRIMARY" },
  { id: "4-Б", name: "4-Б", stage: "PRIMARY" },

  // Основная школа (5–9 классы)
  { id: "5-А", name: "5-А", stage: "MIDDLE" },
  { id: "5-Б", name: "5-Б", stage: "MIDDLE" },
  { id: "6-А", name: "6-А", stage: "MIDDLE" },
  { id: "6-Б", name: "6-Б", stage: "MIDDLE" },
  { id: "7-А", name: "7-А", stage: "MIDDLE" },
  { id: "7-Б", name: "7-Б", stage: "MIDDLE" },
  { id: "8-А", name: "8-А", stage: "MIDDLE" },
  { id: "8-Б", name: "8-Б", stage: "MIDDLE" },
  { id: "9-А", name: "9-А", stage: "MIDDLE" },
  { id: "9-Б", name: "9-Б", stage: "MIDDLE" },

  // Старшая школа (10–11 классы — профили и ИУП)
  { id: "10-А", name: "10-А", stage: "HIGH", specialization: "Физ-Мат / IT" },
  { id: "10-Б", name: "10-Б", stage: "HIGH", specialization: "Соц-Эк" },
  { id: "10-В", name: "10-В", stage: "HIGH", specialization: "Био-Хим" },
  { id: "11-А", name: "11-А", stage: "HIGH", specialization: "Физ-Мат" },
  { id: "11-Б", name: "11-Б", stage: "HIGH", specialization: "Лингвистика" },
  { id: "11-В", name: "11-В", stage: "HIGH", specialization: "Универсальный" },
];

// Пресеты звонков гимназии Примакова
export const GYMNASIUM_BELL_SLOTS = [
  { label: "1 урок", start: "08:30", end: "09:15" },
  { label: "2 урок", start: "09:30", end: "10:15" },
  { label: "3 урок", start: "10:35", end: "11:20", note: "Завтрак" },
  { label: "4 урок", start: "11:40", end: "12:25" },
  { label: "5 урок", start: "12:45", end: "13:30", note: "Обед" },
  { label: "6 урок", start: "13:50", end: "14:35" },
  { label: "7 урок", start: "14:50", end: "15:35" },
  { label: "8 урок", start: "15:45", end: "16:30" },
];

export const formatClassName = (groupId: string, users?: User[]): string => {
  if (!groupId) return "—";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(groupId)) {
    const user = users?.find((u) => u.id === groupId);
    if (user?.groupName) return user.groupName;
    return "10-А";
  }
  if (/^(\d+)([A-ZА-Я])$/i.test(groupId)) {
    const match = groupId.match(/^(\d+)([A-ZА-Я])$/i);
    if (match) {
      const num = match[1];
      const letter = match[2].toUpperCase().replace("A", "А").replace("B", "Б").replace("V", "В");
      return `${num}-${letter}`;
    }
  }
  return groupId;
};

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  schedules,
  subjects,
  teachers,
  allUsers,
  assignments,
  onSubstituteTeacher,
  onAddLesson,
  onDeleteLesson,
  onCreateSchedule,
  onCreateSubject,
  onDeleteSubject,
  onAssignTeacher,
  onRemoveAssignment,
  onUpdateHomework,
  onTriggerPushAlerts,
  onOpenImportMeshModal,
}) => {
  const { t, language } = useLanguage();
  const fieldId = useId();
  const pickTeacher = language === "en" ? "Select a teacher" : "Выберите учителя";
  const pickSubject = language === "en" ? "Select a subject" : "Выберите предмет";
  // Main Navigation Tabs
  const [activeTab, setActiveTab] = useState<"schedules" | "subjects" | "assignments">("schedules");

  // Schedule View Mode: по классам, по ученикам (ИУП), по преподавателям, матрица дня
  const [viewMode, setViewMode] = useState<"CLASSES" | "STUDENTS" | "TEACHERS" | "MATRIX">("CLASSES");

  // Filter stage: ALL, PRIMARY, MIDDLE, HIGH
  const [stageFilter, setStageFilter] = useState<"ALL" | "PRIMARY" | "MIDDLE" | "HIGH">("ALL");

  // Selected Class (can be a specific class e.g. "10-А" or "ALL" for all classes in student mode)
  const [selectedClassId, setSelectedClassId] = useState<string>("10-А");

  // Selected Student for IUP Mode
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [studentSearchQuery, setStudentSearchQuery] = useState("");
  const [expandedStudentIds, setExpandedStudentIds] = useState<Set<string>>(new Set());

  // Selected Teacher for Teacher View Mode
  const [selectedTeacherId, setSelectedTeacherId] = useState("");

  // Date filter (defaults to today)
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    return new Date().toISOString().split("T")[0];
  });

  // Search subjects
  const [searchSubject, setSearchSubject] = useState("");

  // Modals state
  const [homeworkLesson, setHomeworkLesson] = useState<Lesson | null>(null);
  const homeworkLabel = (lesson: Lesson) => lesson.homeworkDescription
    ? (language === "en" ? "Edit homework" : "Изменить ДЗ")
    : (language === "en" ? "Add homework" : "Добавить ДЗ");
  const [isSubModalOpen, setIsSubModalOpen] = useState(false);
  const [selectedLessonForSub, setSelectedLessonForSub] = useState<{ scheduleId: string; lesson: Lesson } | null>(null);
  const [subTeacherId, setSubTeacherId] = useState("");
  const [subComment, setSubComment] = useState("");

  const [isAddSubjectOpen, setIsAddSubjectOpen] = useState(false);
  const [newSubjName, setNewSubjName] = useState("");
  const [newSubjDesc, setNewSubjDesc] = useState("");

  const [isAddLessonOpen, setIsAddLessonOpen] = useState(false);
  // Класс, которому добавляют урок: в шахматке и ИУП он отличается от выбранного в фильтре (AW-32)
  const [lessonClassId, setLessonClassId] = useState("");
  const [newLessonSubject, setNewLessonSubject] = useState("");
  const [newLessonTeacherId, setNewLessonTeacherId] = useState("");
  const [newLessonStart, setNewLessonStart] = useState("08:30");
  const [newLessonEnd, setNewLessonEnd] = useState("09:15");
  const [newLessonRoom, setNewLessonRoom] = useState("301");
  const [newLessonFloor, setNewLessonFloor] = useState(3);
  const [newLessonType, setNewLessonType] = useState<LessonType>("CLASS");
  const [newLessonSubgroup, setNewLessonSubgroup] = useState("");
  const [newLessonStudentId, setNewLessonStudentId] = useState("");
  const [newLessonHw, setNewLessonHw] = useState("");

  // Пустой выбор — подсказка в списке: первый элемент выглядел бы выбранным, пока списки грузятся (AW-27)
  const [selectedTeacherForAssign, setSelectedTeacherForAssign] = useState("");
  const [selectedSubjectForAssign, setSelectedSubjectForAssign] = useState("");

  // Status banners & loading
  const [pushStatusMessage, setPushStatusMessage] = useState<string | null>(null);
  const [isProcessingPush, setIsProcessingPush] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isCreatingSchedule, setIsCreatingSchedule] = useState(false);

  // Helper: Get Teacher Name with fallback
  const getTeacherName = (teacherId: string) => {
    // Пустой teacherId — учётка учителя окончательно удалена
    if (!teacherId) return t("schedule.noTeacher");
    const teacher = teachers.find((u) => u.id === teacherId) || allUsers?.find((u) => u.id === teacherId);
    return teacher ? `${teacher.lastName} ${teacher.firstName}` : teacherId;
  };

  // Helper: List of students matching the search and/or class filter
  const matchingStudents = useMemo(() => {
    if (!allUsers) return [];
    const query = studentSearchQuery.trim().toLowerCase();

    // 1. If user typed a search query, search across ALL students in the whole gymnasium
    if (query) {
      return allUsers.filter(
        (u) =>
          u.role === "STUDENT" &&
          (`${u.lastName} ${u.firstName}`.toLowerCase().includes(query) ||
            u.email.toLowerCase().includes(query) ||
            (u.groupName && u.groupName.toLowerCase().includes(query)))
      );
    }

    // 2. If no search query, filter by selected class
    if (selectedClassId === "ALL") {
      return allUsers.filter((u) => u.role === "STUDENT");
    }

    return allUsers.filter(
      (u) =>
        u.role === "STUDENT" &&
        (u.groupName === selectedClassId ||
          formatClassName(u.groupName || "", allUsers) === formatClassName(selectedClassId, allUsers))
    );
  }, [allUsers, selectedClassId, studentSearchQuery]);

  // Backward compatibility alias for single select
  const classStudents = matchingStudents;

  // Toggle single student expansion
  const toggleStudentExpand = (studentId: string) => {
    setExpandedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  };

  // Check if all matching students are currently expanded
  const isAllStudentsExpanded = useMemo(() => {
    if (matchingStudents.length === 0) return false;
    return matchingStudents.every((st) => expandedStudentIds.has(st.id));
  }, [matchingStudents, expandedStudentIds]);

  // Toggle expand / collapse all matching students
  const toggleExpandAllStudents = () => {
    if (isAllStudentsExpanded) {
      setExpandedStudentIds(new Set());
    } else {
      setExpandedStudentIds(new Set(matchingStudents.map((st) => st.id)));
    }
  };

  // Helper: Get full daily schedule for a specific student on a given date
  const getStudentLessons = useCallback(
    (student: User, date: string): (Lesson & { scheduleId: string })[] => {
      const studentClass = student.groupName || "";
      const results: (Lesson & { scheduleId: string })[] = [];

      const schedulesOnDate = schedules.filter((s) => s.date === date);

      for (const sch of schedulesOnDate) {
        const isStudentClass =
          studentClass &&
          (sch.groupId === studentClass ||
            formatClassName(sch.groupId, allUsers) === formatClassName(studentClass, allUsers));

        for (const l of sch.lessons) {
          // Explicitly assigned to this student
          if (l.studentId === student.id) {
            results.push({ ...l, scheduleId: sch.id });
            continue;
          }
          // General class lesson from student's own class
          if (isStudentClass && (!l.studentId || l.studentId === "") && l.lessonType !== "INDIVIDUAL") {
            results.push({ ...l, scheduleId: sch.id });
          }
        }
      }

      // Sort chronologically by startTime
      return results.sort((a, b) => a.startTime.localeCompare(b.startTime));
    },
    [schedules, allUsers]
  );

  // Pre-fill and open modal to add an individual lesson for a specific student
  const handleOpenAddLessonForStudent = (student: User) => {
    const studentClass = student.groupName || (selectedClassId === "ALL" ? "10-А" : selectedClassId);
    setLessonClassId(studentClass);
    setNewLessonSubject("");
    setNewLessonTeacherId("");
    setNewLessonStart("08:30");
    setNewLessonEnd("09:15");
    setNewLessonRoom("301");
    setNewLessonFloor(3);
    setNewLessonType("INDIVIDUAL");
    setNewLessonSubgroup("ИУП");
    setNewLessonStudentId(student.id);
    setNewLessonHw("");
    setIsAddLessonOpen(true);
    setActionError(null);
  };

  // Filtered classes according to stage filter
  const displayedClasses = useMemo(() => {
    if (stageFilter === "ALL") return ALL_GYMNASIUM_CLASSES;
    return ALL_GYMNASIUM_CLASSES.filter((c) => c.stage === stageFilter);
  }, [stageFilter]);

  const findSchedule = useCallback(
    (classId: string) =>
      schedules.find(
        (s) =>
          (s.groupId === classId || formatClassName(s.groupId, allUsers) === formatClassName(classId, allUsers)) &&
          s.date === selectedDate
      ),
    [schedules, selectedDate, allUsers]
  );

  // Current Schedule for selected Class & Date
  const currentClassSchedule = useMemo(() => {
    if (selectedClassId === "ALL") return undefined;
    return findSchedule(selectedClassId);
  }, [findSchedule, selectedClassId]);

  // Filtered lessons for IUP Student Mode
  const displayedLessons = useMemo(() => {
    if (viewMode === "CLASSES") {
      return currentClassSchedule?.lessons || [];
    }

    if (viewMode === "STUDENTS") {
      if (!currentClassSchedule) return [];
      if (!selectedStudentId) return currentClassSchedule.lessons;

      // Filter: return common class lessons + lessons specifically targeted to this student or their subgroup
      return currentClassSchedule.lessons.filter(
        (l) => !l.studentId || l.studentId === selectedStudentId
      );
    }

    if (viewMode === "TEACHERS") {
      // Find all lessons for the selected teacher across ALL schedules on this date
      const teacherLessons: (Lesson & { groupName: string; scheduleId: string })[] = [];
      schedules
        .filter((s) => s.date === selectedDate)
        .forEach((s) => {
          s.lessons
            .filter((l) => selectedTeacherId && l.teacherId === selectedTeacherId)
            .forEach((l) => {
              teacherLessons.push({
                ...l,
                groupName: formatClassName(s.groupId, allUsers),
                scheduleId: s.id,
              });
            });
        });
      return teacherLessons.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }

    return [];
  }, [viewMode, currentClassSchedule, selectedStudentId, selectedTeacherId, schedules, selectedDate, allUsers]);

  // Collision detection for Teacher
  const checkTeacherCollision = (
    teacherId: string,
    targetDate: string,
    startTime: string,
    endTime: string,
    excludeLessonId?: string
  ) => {
    // Уроки без учителя не конфликтуют между собой
    if (!teacherId) return { hasConflict: false };
    for (const s of schedules) {
      if (s.date !== targetDate) continue;
      for (const l of s.lessons) {
        if (excludeLessonId && l.id === excludeLessonId) continue;
        if (l.teacherId === teacherId) {
          if (startTime < l.endTime && endTime > l.startTime) {
            return {
              hasConflict: true,
              conflictingLesson: l,
              conflictingGroup: formatClassName(s.groupId, allUsers),
            };
          }
        }
      }
    }
    return { hasConflict: false };
  };

  // Collision detection for Room
  const checkRoomCollision = (
    roomNumber: string,
    targetDate: string,
    startTime: string,
    endTime: string,
    excludeLessonId?: string
  ) => {
    for (const s of schedules) {
      if (s.date !== targetDate) continue;
      for (const l of s.lessons) {
        if (excludeLessonId && l.id === excludeLessonId) continue;
        if (l.room === roomNumber) {
          if (startTime < l.endTime && endTime > l.startTime) {
            return {
              hasConflict: true,
              conflictingLesson: l,
              conflictingGroup: formatClassName(s.groupId, allUsers),
            };
          }
        }
      }
    }
    return { hasConflict: false };
  };

  // Filter subjects for directory tab
  const filteredSubjects = useMemo(() => {
    return subjects.filter(
      (s) =>
        s.name.toLowerCase().includes(searchSubject.toLowerCase()) ||
        (s.description && s.description.toLowerCase().includes(searchSubject.toLowerCase()))
    );
  }, [subjects, searchSubject]);

  // Check which teachers are accredited for the chosen subject
  const accreditedTeachersForSubject = useMemo(() => {
    const selectedSubjObj = subjects.find((s) => s.name === newLessonSubject);
    if (!selectedSubjObj) return [];
    return assignments
      .filter((a) => a.subjectId === selectedSubjObj.id)
      .map((a) => a.teacherId);
  }, [subjects, newLessonSubject, assignments]);

  // Handlers
  const handleOpenSubstituteModal = (scheduleId: string, lesson: Lesson) => {
    setSelectedLessonForSub({ scheduleId, lesson });
    setSubTeacherId("");
    setSubComment("Замена по болезни");
    setIsSubModalOpen(true);
    setActionError(null);
  };

  const handleSubmitSubstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLessonForSub || !subTeacherId) return;

    try {
      await onSubstituteTeacher(
        selectedLessonForSub.scheduleId,
        selectedLessonForSub.lesson.id,
        subTeacherId,
        subComment
      );
      setIsSubModalOpen(false);
      setSelectedLessonForSub(null);
    } catch (err: any) {
      setActionError(err.message || "Ошибка при оформлении замены");
    }
  };

  const handleDeleteLesson = async (scheduleId: string, lessonId: string) => {
    if (onDeleteLesson) {
      try {
        await onDeleteLesson(scheduleId, lessonId);
      } catch (err: any) {
        setActionError(err.message || "Ошибка при отмене урока");
      }
    }
  };

  const handleCreateSubjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjName.trim()) return;

    try {
      await onCreateSubject(newSubjName.trim(), newSubjDesc.trim());
      setIsAddSubjectOpen(false);
      setNewSubjName("");
      setNewSubjDesc("");
    } catch (err: any) {
      setActionError(err.message || "Ошибка при создании предмета");
    }
  };

  const handleAssignTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeacherForAssign || !selectedSubjectForAssign) return;

    try {
      await onAssignTeacher(selectedTeacherForAssign, selectedSubjectForAssign);
    } catch (err: any) {
      setActionError(err.message || "Ошибка при назначении учителя");
    }
  };

  const handleCreateScheduleForCurrentDay = async () => {
    if (!onCreateSchedule) return;
    setIsCreatingSchedule(true);
    setActionError(null);
    try {
      await onCreateSchedule(selectedClassId, selectedDate);
    } catch (err: any) {
      setActionError(err.message || "Не удалось создать расписание на этот день");
    } finally {
      setIsCreatingSchedule(false);
    }
  };

  const handleOpenAddLessonModal = (classId = selectedClassId, slot = GYMNASIUM_BELL_SLOTS[0]) => {
    setLessonClassId(classId);
    setNewLessonSubject("");
    setNewLessonTeacherId("");
    setNewLessonStart(slot.start);
    setNewLessonEnd(slot.end);
    setNewLessonRoom("301");
    setNewLessonFloor(3);
    setNewLessonType("CLASS");
    setNewLessonSubgroup("");
    setNewLessonStudentId(selectedStudentId || "");
    setNewLessonHw("");
    setIsAddLessonOpen(true);
    setActionError(null);
  };

  const handleAddLessonSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    let scheduleIdToUse = findSchedule(lessonClassId)?.id ?? "";

    if (!scheduleIdToUse) {
      if (onCreateSchedule) {
        try {
          const created = await onCreateSchedule(lessonClassId, selectedDate);
          scheduleIdToUse = created?.id || "";
        } catch (err: any) {
          setActionError("Сначала создайте расписание на выбранную дату.");
          return;
        }
      } else {
        setActionError("Расписание для этого класса не найдено. Выберите существующее расписание.");
        return;
      }
    }

    // Check teacher collision
    const teacherCol = checkTeacherCollision(newLessonTeacherId, selectedDate, newLessonStart, newLessonEnd);
    if (teacherCol.hasConflict) {
      setActionError(
        `Конфликт: Преподаватель уже ведет урок в ${teacherCol.conflictingLesson?.startTime} в классе ${teacherCol.conflictingGroup}`
      );
      return;
    }

    try {
      await onAddLesson({
        scheduleId: scheduleIdToUse,
        subject: newLessonSubject,
        teacherId: newLessonTeacherId,
        startTime: newLessonStart,
        endTime: newLessonEnd,
        roomNumber: newLessonRoom,
        floor: newLessonFloor,
        homeworkDescription: newLessonHw,
        lessonType: newLessonType,
        subgroupName: newLessonSubgroup,
        studentId: newLessonStudentId || undefined,
      });
      setIsAddLessonOpen(false);
      setActionError(null);
    } catch (err: any) {
      setActionError(err.message || "Ошибка при добавлении урока");
    }
  };

  const handleTriggerPush = async () => {
    setIsProcessingPush(true);
    setPushStatusMessage(null);
    try {
      const res = await onTriggerPushAlerts();
      setPushStatusMessage(`Проверено задач: ${res.checkedCount}. Отправлено уведомлений: ${res.sentCount}`);
    } catch (err: any) {
      setPushStatusMessage(`Ошибка при отправке: ${err.message || "Неизвестная ошибка"}`);
    } finally {
      setIsProcessingPush(false);
    }
  };

  // Helper badge for lesson types
  const renderLessonTypeBadge = (type?: LessonType, subgroup?: string, studentId?: string) => {
    if (type === "SUBGROUP") {
      return (
        <span className="px-2 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 font-semibold rounded-md text-[10.5px]">
          Подгруппа: {subgroup || "1"}
        </span>
      );
    }
    if (type === "PROFILE") {
      return (
        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold rounded-md text-[10.5px]">
          Профиль: {subgroup || "Спецкурс"}
        </span>
      );
    }
    if (type === "INDIVIDUAL" || studentId) {
      const student = allUsers?.find((u) => u.id === studentId);
      return (
        <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 font-semibold rounded-md text-[10.5px]">
          ИУП: {student ? `${student.lastName} ${student.firstName}` : "Индивидуальный план"}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 bg-slate-100 text-slate-600 font-medium rounded-md text-[10.5px]">
        Общеклассный
      </span>
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">{t("schedule.title")}</h1>
          <p className="text-sm text-slate-500">
            {t("schedule.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleTriggerPush}
            disabled={isProcessingPush}
            className="flex items-center gap-2 px-4 py-2 border border-slate-200 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 transition-all cursor-pointer shadow-sm disabled:opacity-50"
            title={language === "en" ? "Check deadlines due in 24h & 2h and dispatch push notifications" : "Проверить дедлайны через 24ч и 2ч и разослать push-уведомления"}
          >
            <Icon className="text-amber-500 text-sm" name="notifications_active" />
            {isProcessingPush ? (language === "en" ? "Dispatching..." : "Рассылка...") : t("schedule.pushAlerts")}
          </button>

          {onOpenImportMeshModal && (
            <button
              onClick={onOpenImportMeshModal}
              className="flex items-center gap-2 px-4 py-2 bg-red-50 border border-red-200 text-red-900 rounded-xl text-xs font-bold hover:bg-red-100 transition-all cursor-pointer shadow-sm"
              title={language === "en" ? "Import MES Grade Books (CSV)" : "Импорт ведомостей оценок МЭШ (CSV)"}
            >
              <Icon className="text-primary text-sm" name="grade" />
              {t("schedule.importMesh")}
            </button>
          )}
        </div>
      </div>

      {/* Push Status Toast */}
      {pushStatusMessage && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Icon className="text-emerald-600 text-sm" name="check_circle" />
            {pushStatusMessage}
          </span>
          <button aria-label={t("modals.close")} onClick={() => setPushStatusMessage(null)} className="text-emerald-700 hover:text-emerald-900 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Error Banner */}
      {actionError && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Icon className="text-red-600 text-sm" name="error" />
            {actionError}
          </span>
          <button aria-label={t("modals.close")} onClick={() => setActionError(null)} className="text-red-700 hover:text-red-900 font-bold">
            ✕
          </button>
        </div>
      )}

      {/* Main Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 gap-x-8 gap-y-2">
        <button
          onClick={() => setActiveTab("schedules")}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === "schedules"
              ? "border-b-2 border-primary text-primary"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Icon className="text-base" name="calendar_month" />
          {t("schedule.tabTimetable")}
        </button>

        <button
          onClick={() => setActiveTab("subjects")}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === "subjects"
              ? "border-b-2 border-primary text-primary"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Icon className="text-base" name="auto_stories" />
          {t("schedule.tabSubjects")} ({subjects.length})
        </button>

        <button
          onClick={() => setActiveTab("assignments")}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === "assignments"
              ? "border-b-2 border-primary text-primary"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Icon className="text-base" name="assignment_ind" />
          {t("schedule.tabAssignments")} ({assignments.length})
        </button>
      </div>

      {/* TAB 1: SCHEDULES */}
      {activeTab === "schedules" && (
        <div className="space-y-6">
          {/* Controls Bar: View Modes & Date */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* View Mode Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-1">{language === "en" ? "View:" : "Режим:"}</span>
                <button
                  onClick={() => setViewMode("CLASSES")}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    viewMode === "CLASSES"
                      ? "bg-primary text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {t("schedule.byClasses")}
                </button>

                <button
                  onClick={() => setViewMode("STUDENTS")}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    viewMode === "STUDENTS"
                      ? "bg-primary text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <Icon className="text-[14px]" name="school" />
                  {t("schedule.byStudents")}
                </button>

                <button
                  onClick={() => setViewMode("TEACHERS")}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    viewMode === "TEACHERS"
                      ? "bg-primary text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <Icon className="text-[14px]" name="badge" />
                  {t("schedule.byTeachers")}
                </button>

                <button
                  onClick={() => setViewMode("MATRIX")}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    viewMode === "MATRIX"
                      ? "bg-primary text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <Icon className="text-[14px]" name="grid_view" />
                  {language === "en" ? "Day Matrix" : "Шахматка дня (Matrix)"}
                </button>
              </div>

              {/* Date Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{language === "en" ? "Date:" : "Дата:"}</span>
                <input
                  type="date"
                  aria-label={language === "en" ? "Date" : "Дата"}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-primary bg-white shadow-sm"
                />
                <button
                  onClick={() => {
                    const today = new Date().toISOString().split("T")[0];
                    setSelectedDate(today);
                  }}
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer transition-all"
                >
                  {language === "en" ? "Today" : "Сегодня"}
                </button>
              </div>
            </div>

            {/* Stage Selector (Primary / Middle / High) - only if in CLASSES or STUDENTS mode */}
            {viewMode !== "TEACHERS" && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-400 mr-1">Ступень:</span>
                  {[
                    { id: "ALL", label: "Все ступени" },
                    { id: "PRIMARY", label: "1–4 Начальная" },
                    { id: "MIDDLE", label: "5–9 Основная" },
                    { id: "HIGH", label: "10–11 Старшая / Профили" },
                  ].map((st) => (
                    <button
                      key={st.id}
                      onClick={() => setStageFilter(st.id as any)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        stageFilter === st.id
                          ? "bg-slate-800 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="text-xs text-slate-400 font-medium">
                  Всего классов в гимназии: {ALL_GYMNASIUM_CLASSES.length}
                </div>
              </div>
            )}

            {/* Class Buttons Grid */}
            {viewMode !== "TEACHERS" && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2">
                <span className="text-xs font-bold text-slate-400 mr-2">Класс:</span>
                {viewMode === "STUDENTS" && (
                  <button
                    onClick={() => {
                      setSelectedClassId("ALL");
                      setSelectedStudentId("");
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer relative ${
                      selectedClassId === "ALL" && !studentSearchQuery
                        ? "bg-primary text-white shadow-sm"
                        : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60"
                    }`}
                  >
                    Все классы
                  </button>
                )}
                {displayedClasses.map((cls) => {
                  const isSelected = selectedClassId === cls.id;
                  const hasScheduleOnDate = schedules.some(
                    (s) =>
                      (s.groupId === cls.id ||
                        formatClassName(s.groupId, allUsers) === formatClassName(cls.id, allUsers)) &&
                      s.date === selectedDate
                  );

                  return (
                    <button
                      key={cls.id}
                      onClick={() => {
                        setSelectedClassId(cls.id);
                        setSelectedStudentId("");
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer relative ${
                        isSelected
                          ? "bg-primary text-white shadow-sm"
                          : hasScheduleOnDate
                          ? "bg-red-50 text-red-950 border border-red-200 hover:bg-red-100"
                          : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60"
                      }`}
                      title={cls.specialization ? `${cls.name}: ${cls.specialization}` : cls.name}
                    >
                      {cls.name}
                      {cls.specialization && (
                        <span className="ml-1 text-[10px] font-normal">
                          ({cls.specialization.split(" ")[0]})
                        </span>
                      )}
                      {hasScheduleOnDate && !isSelected && (
                        <span className="inline-block w-1.5 h-1.5 bg-red-600 rounded-full ml-1.5"></span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Teacher View Subselector */}
            {viewMode === "TEACHERS" && (
              <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex items-center gap-2">
                  <Icon className="text-blue-600 text-sm" name="school" />
                  <span className="text-xs font-bold text-slate-700">Преподаватель:</span>
                </div>
                <select
                  aria-label={pickTeacher}
                  value={selectedTeacherId}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-primary bg-white shadow-sm"
                >
                  <option value="">{pickTeacher}</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.lastName} {t.firstName} — {t.email}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-slate-400 font-medium whitespace-nowrap">
                  Всего учителей: {teachers.length}
                </span>
              </div>
            )}
          </div>

          {/* Schedule Body: Mode-Specific Rendering */}
          {viewMode === "MATRIX" ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-bold text-slate-800">
                    Интерактивная шахматка параллелей на {selectedDate}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Сетка звонков 1–8 гимназии по классам • Проверка коллизий и покрытие уроками
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Ступень:</span>
                  {(["ALL", "HIGH", "MIDDLE", "PRIMARY"] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setStageFilter(st)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                        stageFilter === st
                          ? "bg-primary text-white shadow-xs"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {st === "ALL" ? "Все классы" : st === "HIGH" ? "10–11 (Старшая)" : st === "MIDDLE" ? "5–9 (Основная)" : "1–4 (Начальная)"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left min-w-[900px]">
                  <thead>
                    <tr>
                      <th className="p-2.5 border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase w-32 text-center">
                        Звонки
                      </th>
                      {displayedClasses.map((c) => (
                        <th key={c.id} className="p-2 border border-slate-200 bg-slate-50 text-center min-w-[130px]">
                          <div className="font-bold text-xs text-on-surface">{c.name}</div>
                          {c.specialization && (
                            <div className="text-[9px] text-slate-400 truncate max-w-[120px]">{c.specialization}</div>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {GYMNASIUM_BELL_SLOTS.map((slot) => (
                      <tr key={slot.label} className="hover:bg-slate-50/50">
                        <td className="p-2 border border-slate-200 text-center bg-slate-50/70">
                          <div className="font-bold text-xs text-on-surface">{slot.label}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{slot.start} – {slot.end}</div>
                          {slot.note && (
                            <span className="text-[9px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full mt-0.5 inline-block border border-amber-200">
                              {slot.note}
                            </span>
                          )}
                        </td>
                        {displayedClasses.map((c) => {
                          const sched = schedules.find((s) => s.groupId === c.id && s.date.startsWith(selectedDate));
                          const lesson = sched?.lessons.find(
                            (l) => l.startTime === slot.start || (l.startTime <= slot.start && l.endTime >= slot.end)
                          );
                          const hasTeacherCollision = lesson ? checkTeacherCollision(lesson.teacherId, slot.start, slot.end, sched?.id || "").hasConflict : false;

                          return (
                            <td key={c.id} className="p-1.5 border border-slate-200 align-top">
                              {lesson ? (
                                <div className={`p-2 rounded-xl border text-xs flex flex-col justify-between min-h-[64px] gap-1 transition-all ${
                                  hasTeacherCollision
                                    ? "bg-red-50/90 border-red-300 text-red-950 shadow-xs"
                                    : "bg-slate-50/90 border-slate-200/80 text-on-surface"
                                }`}>
                                  <div className="font-bold text-[11px] leading-tight flex items-start justify-between gap-1">
                                    <span className="truncate">{lesson.subject}</span>
                                    {hasTeacherCollision && (
                                      <span title="Конфликт преподавателя в этот слот"><Icon name="warning" className="text-xs text-red-600 flex-shrink-0" /></span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-slate-500 leading-tight truncate">
                                    {lesson.teacherName || getTeacherName(lesson.teacherId)}
                                  </div>
                                  <div className="flex items-center justify-between text-[9px] text-slate-400 pt-0.5">
                                    <span className="font-mono">Каб. {lesson.room}</span>
                                    {onDeleteLesson && (
                                      <button aria-label={`${language === "en" ? "Cancel lesson" : "Отменить урок"}: ${lesson.subject}, ${c.name}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (confirm(`Отменить урок "${lesson.subject}" для ${c.name}?`)) {
                                            handleDeleteLesson(sched?.id || "", lesson.id);
                                          }
                                        }}
                                        title="Отменить урок"
                                        className="text-slate-400 hover:text-red-700 cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedClassId(c.id);
                                    handleOpenAddLessonModal(c.id, slot);
                                  }}
                                  className="h-16 w-full flex items-center justify-center text-slate-500 hover:text-primary hover:bg-red-50/40 rounded-xl transition-all cursor-pointer border border-transparent hover:border-red-200"
                                  title={`Назначить урок в ${slot.label} для ${c.name}`}
                                >
                                  <span className="text-[11px] font-bold">+</span>
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : viewMode === "STUDENTS" ? (
            /* ============================================================== */
            /* VIEW MODE: STUDENTS (IUP ACCORDION VIEW)                       */
            /* ============================================================== */
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-4">
              {/* Header with Title and "Раскрыть для всех" button */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-700 font-black text-sm">
                    <Icon className="text-amber-600" name="school" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-800">
                      Индивидуальные учебные планы (ИУП)
                    </h2>
                    <p className="text-xs text-slate-500">
                      {studentSearchQuery
                        ? `Поиск по всей гимназии: "${studentSearchQuery}" • Найдено: ${matchingStudents.length} учеников`
                        : selectedClassId === "ALL"
                        ? `Все параллели • Всего учеников: ${matchingStudents.length}`
                        : `Класс ${selectedClassId} • Учеников в классе: ${matchingStudents.length}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={toggleExpandAllStudents}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                  >
                    <Icon className="text-sm" name={isAllStudentsExpanded ? "unfold_less" : "unfold_more"} />
                    {isAllStudentsExpanded ? "Свернуть все" : "Раскрыть для всех"}
                  </button>
                </div>
              </div>

              {/* Live Search Input for ANY Student in Gymnasium */}
              <div className="relative w-full">
                <Icon className="absolute left-3.5 inset-y-0 my-auto text-slate-400 text-base" name="person_search" />
                <input
                  type="text"
                  placeholder="Введите фамилию или имя любого ученика гимназии (например: Морозов, Попов, Анна)..."
                  aria-label={language === "en" ? "Find a student" : "Поиск ученика"}
                  value={studentSearchQuery}
                  onChange={(e) => setStudentSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white shadow-xs"
                />
                {studentSearchQuery && (
                  <button
                    aria-label={language === "en" ? "Clear search" : "Очистить поиск"}
                    onClick={() => setStudentSearchQuery("")}
                    className="absolute right-1 inset-y-0 my-auto text-slate-400 hover:text-slate-600 text-xs font-bold w-6 h-6 flex items-center justify-center cursor-pointer rounded-full hover:bg-slate-100"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Empty State if no students match */}
              {matchingStudents.length === 0 ? (
                <div className="py-16 text-center">
                  <div className="w-16 h-16 mx-auto mb-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-center text-slate-400">
                    <Icon className="text-3xl" name="person_off" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-700 mb-1">Ученики не найдены</h3>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto">
                    {studentSearchQuery
                      ? `По запросу "${studentSearchQuery}" не найдено учеников. Проверьте правильность написания фамилии.`
                      : `В выбранном классе ${selectedClassId} пока нет зарегистрированных учеников.`}
                  </p>
                </div>
              ) : (
                /* Student Accordion Cards */
                <div className="space-y-3 pt-2">
                  {matchingStudents.map((st) => {
                    const isExpanded = isAllStudentsExpanded || expandedStudentIds.has(st.id);
                    const stLessons = getStudentLessons(st, selectedDate);
                    const stClass = st.groupName || selectedClassId;

                    return (
                      <div
                        key={st.id}
                        className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden transition-all hover:border-slate-300"
                      >
                        {/* Clickable Card Header */}
                        <div
                          onClick={() => toggleStudentExpand(st.id)}
                          className="p-4 flex items-center justify-between cursor-pointer bg-slate-50/60 hover:bg-slate-100/60 transition-colors select-none"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 text-white font-black text-xs flex items-center justify-center shadow-xs">
                              {st.lastName?.[0] || ""}{st.firstName?.[0] || ""}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-bold text-slate-900">
                                  {st.lastName} {st.firstName}
                                </span>
                                <span className="px-2 py-0.5 bg-amber-50 text-amber-900 border border-amber-200/80 rounded-md text-[10.5px] font-bold">
                                  {stClass}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400">{st.email}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <span
                              className={`px-3 py-1 rounded-xl text-xs font-bold border ${
                                stLessons.length > 0
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-slate-100 text-slate-500 border-slate-200"
                              }`}
                            >
                              {stLessons.length} {stLessons.length === 1 ? "урок" : stLessons.length >= 2 && stLessons.length <= 4 ? "урока" : "уроков"} на {selectedDate}
                            </span>

                            <Icon className="text-slate-400 text-lg transition-transform duration-200" name={isExpanded ? "expand_less" : "expand_more"} />
                          </div>
                        </div>

                        {/* Expanded Schedule Content */}
                        {isExpanded && (
                          <div className="p-4 border-t border-slate-100 bg-white space-y-3">
                            {stLessons.length === 0 ? (
                              <div className="py-6 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                                <p className="text-xs text-slate-500 mb-3">
                                  На выбранную дату ({selectedDate}) уроков для данного ученика нет.
                                </p>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenAddLessonForStudent(st);
                                  }}
                                  className="px-3 py-1.5 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-hover transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
                                >
                                  <Icon className="text-sm" name="add" />
                                  Добавить урок в ИУП ученика
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {stLessons.map((lesson, lIdx) => (
                                  <div
                                    key={lesson.id || lIdx}
                                    className="p-3 rounded-xl border border-slate-100 bg-slate-50/40 hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                  >
                                    <div className="flex items-center gap-3">
                                      <div className="w-20 text-center py-1.5 px-2 bg-white border border-slate-200 rounded-lg shadow-xs">
                                        <span className="text-xs font-black text-slate-800">{lesson.startTime}</span>
                                        <div className="text-[10px] text-slate-400 font-semibold">{lesson.endTime}</div>
                                      </div>

                                      <div className="space-y-0.5">
                                        <div className="flex items-center gap-2">
                                          <span className="text-xs font-bold text-slate-800">{lesson.subject}</span>
                                          {lesson.studentId === st.id ? (
                                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded text-[10px] font-bold">
                                              ИУП / Персональный
                                            </span>
                                          ) : (
                                            renderLessonTypeBadge(lesson.lessonType, lesson.subgroupName, lesson.studentId)
                                          )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-slate-500">
                                          <span className="flex items-center gap-1 font-semibold text-slate-700">
                                            <Icon className="text-xs text-slate-400" name="person" />
                                            {lesson.teacherName || getTeacherName(lesson.teacherId)}
                                          </span>
                                          <span className="flex items-center gap-1">
                                            <Icon className="text-xs text-slate-400" name="meeting_room" />
                                            Каб. {lesson.room} (эт. {lesson.floor || 1})
                                          </span>
                                          {lesson.homeworkDescription && (
                                            <span className="text-slate-400 italic">ДЗ: {lesson.homeworkDescription}</span>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-end gap-2 self-end sm:self-center">
                                      <button
                                        onClick={() => setHomeworkLesson(lesson)}
                                        className="px-2.5 py-1 rounded-lg text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition-all cursor-pointer"
                                      >
                                        {homeworkLabel(lesson)}
                                      </button>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenSubstituteModal(lesson.scheduleId, lesson);
                                        }}
                                        className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                                      >
                                        <Icon className="text-xs text-amber-600" name="published_with_changes" />
                                        Замена
                                      </button>
                                      {onDeleteLesson && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            if (confirm(`Отменить и удалить урок "${lesson.subject}"?`)) {
                                              handleDeleteLesson(lesson.scheduleId, lesson.id);
                                            }
                                          }}
                                          title="Отменить урок"
                                          className="p-1 hover:bg-red-50 text-slate-400 hover:text-red-700 rounded-lg transition-colors cursor-pointer"
                                        >
                                          <Icon className="text-xs" name="delete" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ))}

                                <div className="pt-2 flex justify-end">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleOpenAddLessonForStudent(st);
                                    }}
                                    className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                                  >
                                    <Icon className="text-xs" name="add" />
                                    Добавить урок ученику
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* ============================================================== */
            /* VIEW MODE: CLASSES & TEACHERS (TIMETABLE VIEW)                */
            /* ============================================================== */
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center text-primary font-black text-sm">
                    {viewMode === "TEACHERS" ? (
                      <Icon className="text-primary" name="badge" />
                    ) : (
                      selectedClassId
                    )}
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-800">
                    {viewMode === "TEACHERS"
                      ? selectedTeacherId ? `Расписание преподавателя: ${getTeacherName(selectedTeacherId)}` : pickTeacher
                      : `Расписание класса ${selectedClassId}`}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Дата: {selectedDate} • Уроков запланировано: {displayedLessons.length}
                  </p>
                </div>
              </div>

              {viewMode !== "TEACHERS" && (
                <div className="flex flex-wrap items-center gap-2">
                  {!currentClassSchedule && (
                    <button
                      onClick={handleCreateScheduleForCurrentDay}
                      disabled={isCreatingSchedule}
                      className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                    >
                      <Icon className="text-sm" name="add_circle" />
                      {isCreatingSchedule ? "Создание..." : "Инициализировать день"}
                    </button>
                  )}

                  <button
                    onClick={() => handleOpenAddLessonModal()}
                    className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
                  >
                    <Icon className="text-sm" name="add" />
                    Добавить урок в этот день
                  </button>
                </div>
              )}
            </div>

            {/* Empty State */}
            {displayedLessons.length === 0 ? (
              <div className="py-16 text-center">
                <div className="w-16 h-16 mx-auto mb-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-center text-slate-400">
                  <Icon className="text-3xl" name="event_busy" />
                </div>
                <h3 className="text-sm font-bold text-slate-700 mb-1">На эту дату уроков нет</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto mb-6">
                  {viewMode === "TEACHERS"
                    ? "У данного преподавателя нет занятий в выбранный день."
                    : `Для класса ${selectedClassId} на ${selectedDate} еще не составлено расписание.`}
                </p>
                {viewMode !== "TEACHERS" && (
                  <button
                    onClick={() => handleOpenAddLessonModal()}
                    className="px-4 py-2 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-hover transition-all cursor-pointer inline-flex items-center gap-2"
                  >
                    <Icon className="text-sm" name="add" />
                    Добавить первый урок
                  </button>
                )}
              </div>
            ) : (
              /* Lessons List */
              <div className="space-y-3">
                {displayedLessons.map((lesson, idx) => (
                  <div
                    key={lesson.id || idx}
                    className="p-4 rounded-xl border border-slate-100 hover:border-slate-200 hover:shadow-sm transition-all bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start md:items-center gap-4">
                      {/* Time Slot */}
                      <div className="w-24 text-center py-2 px-3 bg-white border border-slate-200 rounded-xl shadow-xs">
                        <span className="text-xs font-black text-slate-800 tracking-wider">
                          {lesson.startTime}
                        </span>
                        <div className="text-[10px] text-slate-400 font-semibold">{lesson.endTime}</div>
                      </div>

                      {/* Lesson Details */}
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-800">{lesson.subject}</span>
                          {renderLessonTypeBadge(lesson.lessonType, lesson.subgroupName, lesson.studentId)}
                          {(lesson as any).groupName && (
                            <span className="px-2 py-0.5 bg-red-50 text-primary font-bold rounded-md text-[10.5px]">
                              Класс {(lesson as any).groupName}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <Icon className="text-[14px] text-slate-400" name="person" />
                            <span className="font-semibold text-slate-700">
                              {lesson.teacherName || getTeacherName(lesson.teacherId)}
                            </span>
                          </span>

                          <span className="flex items-center gap-1">
                            <Icon className="text-[14px] text-slate-400" name="meeting_room" />
                            Кабинет {lesson.room} (этаж {lesson.floor || 1})
                          </span>

                          {lesson.homeworkDescription && (
                            <span className="flex items-center gap-1 text-slate-400">
                              <Icon className="text-[14px]" name="assignment" />
                              ДЗ: {lesson.homeworkDescription}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-end gap-2 self-end md:self-center">
                      <button
                        onClick={() => setHomeworkLesson(lesson)}
                        className="px-3 py-1.5 rounded-xl text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition-all cursor-pointer"
                      >
                        {homeworkLabel(lesson)}
                      </button>
                      <button
                        onClick={() =>
                          handleOpenSubstituteModal(
                            (lesson as any).scheduleId || currentClassSchedule?.id || "",
                            lesson
                          )
                        }
                        className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                      >
                        <Icon className="text-sm text-amber-600" name="published_with_changes" />
                        Оформить замену
                      </button>
                      {onDeleteLesson && (
                        <button
                          onClick={() => {
                            if (confirm(`Отменить и удалить урок "${lesson.subject}"?`)) {
                              handleDeleteLesson(
                                (lesson as any).scheduleId || currentClassSchedule?.id || "",
                                lesson.id
                              );
                            }
                          }}
                          title="Отменить/удалить урок"
                          className="p-1.5 hover:bg-red-50 text-slate-400 hover:text-red-700 rounded-xl transition-colors cursor-pointer"
                        >
                          <Icon className="text-base" name="delete" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* TAB 2: SUBJECTS DIRECTORY */}
      {activeTab === "subjects" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-800">Справочник учебных дисциплин</h2>
              <p className="text-xs text-slate-500">
                Базовые и профильные предметы гимназии Примакова с привязкой к кафедрам.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                placeholder="Поиск предмета..."
                aria-label={language === "en" ? "Find a subject" : "Поиск предмета"}
                value={searchSubject}
                onChange={(e) => setSearchSubject(e.target.value)}
                className="px-3.5 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white w-full sm:w-64 shadow-xs"
              />
              <button
                onClick={() => setIsAddSubjectOpen(true)}
                className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm whitespace-nowrap"
              >
                <Icon className="text-sm" name="add" />
                Новый предмет
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredSubjects.map((subj) => {
              const assignedTeachersCount = assignments.filter((a) => a.subjectId === subj.id).length;

              return (
                <div
                  key={subj.id}
                  className="p-4 rounded-xl border border-slate-200/80 hover:border-slate-300 hover:shadow-xs transition-all bg-white flex flex-col justify-between space-y-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-slate-800 text-sm">{subj.name}</h3>
                      <button
                        onClick={() => onDeleteSubject(subj.id)}
                        className="text-slate-300 hover:text-red-500 transition-colors p-1"
                        title="Удалить предмет"
                      >
                        <Icon className="text-sm" name="delete" />
                      </button>
                    </div>
                    {subj.description && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                        {subj.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-400 font-medium">Закреплено учителей:</span>
                    <span className="font-bold px-2 py-0.5 bg-slate-100 rounded-md text-slate-700">
                      {assignedTeachersCount}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: TEACHER ASSIGNMENTS */}
      {activeTab === "assignments" && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-800">Матрица закрепления преподавателей</h2>
              <p className="text-xs text-slate-500">
                Связка учителей с предметами. Используется для валидации расписания и подбора замен.
              </p>
            </div>
          </div>

          {/* Quick Assign Form */}
          <form
            onSubmit={handleAssignTeacherSubmit}
            className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col md:flex-row items-center gap-3"
          >
            <div className="flex-1 w-full">
              <label htmlFor={`${fieldId}-1`} className="text-[11px] font-bold text-slate-500 block mb-1">Преподаватель:</label>
              <select
                id={`${fieldId}-1`}
                value={selectedTeacherForAssign}
                onChange={(e) => setSelectedTeacherForAssign(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-primary bg-white shadow-xs"
                required
              >
                <option value="">{pickTeacher}</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.lastName} {t.firstName} ({t.email})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 w-full">
              <label htmlFor={`${fieldId}-2`} className="text-[11px] font-bold text-slate-500 block mb-1">Предмет:</label>
              <select
                id={`${fieldId}-2`}
                value={selectedSubjectForAssign}
                onChange={(e) => setSelectedSubjectForAssign(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-primary bg-white shadow-xs"
                required
              >
                <option value="">{pickSubject}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="self-end w-full md:w-auto mt-2 md:mt-0">
              <button
                type="submit"
                className="w-full md:w-auto px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Icon className="text-sm" name="link" />
                Закрепить предмет
              </button>
            </div>
          </form>

          {/* Table of assignments */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Преподаватель</th>
                  <th className="py-3 px-4">Предмет</th>
                  <th className="py-3 px-4">Дата назначения</th>
                  <th className="py-3 px-4 text-right">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Назначения еще не сформированы. Закрепите учителей через форму выше.
                    </td>
                  </tr>
                ) : (
                  assignments.map((a, i) => (
                    <tr key={`${a.teacherId}-${a.subjectId}-${i}`} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-bold text-slate-800">
                        {a.teacherName || getTeacherName(a.teacherId)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-1 bg-red-50 text-primary font-semibold rounded-lg text-xs">
                          {a.subjectName || subjects.find((s) => s.id === a.subjectId)?.name || "—"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {a.createdAt ? new Date(a.createdAt).toLocaleDateString("ru") : "—"}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => onRemoveAssignment(a.teacherId, a.subjectId)}
                          className="text-slate-400 hover:text-red-500 font-medium transition-colors cursor-pointer"
                        >
                          Снять назначение
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {homeworkLesson && (
        <HomeworkModal lesson={homeworkLesson} onSave={onUpdateHomework} onClose={() => setHomeworkLesson(null)} />
      )}

      {/* MODAL 1: ADD LESSON */}
      {isAddLessonOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="glass-modal animate-modal-pop rounded-3xl max-w-xl w-full p-6 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-800">Добавить урок в расписание</h3>
              <button aria-label={t("modals.close")} onClick={() => setIsAddLessonOpen(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleAddLessonSubmit} className="space-y-4">
              {/* Class & Date Banner */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-400 font-medium">Класс: </span>
                  <span className="font-bold text-slate-800">{lessonClassId}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium">Дата: </span>
                  <span className="font-bold text-slate-800">{selectedDate}</span>
                </div>
              </div>

              {/* Subject */}
              <div>
                <label htmlFor={`${fieldId}-3`} className="text-xs font-semibold text-slate-700 block mb-1">Предмет:</label>
                <select
                  id={`${fieldId}-3`}
                  name="subject"
                  value={newLessonSubject}
                  onChange={(e) => setNewLessonSubject(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                  required
                >
                  <option value="">{pickSubject}</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} {s.description ? `(${s.description})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Teacher */}
              <div>
                <label htmlFor={`${fieldId}-4`} className="text-xs font-semibold text-slate-700 block mb-1">Преподаватель:</label>
                <select
                  id={`${fieldId}-4`}
                  name="teacherId"
                  value={newLessonTeacherId}
                  onChange={(e) => setNewLessonTeacherId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                  required
                >
                  <option value="">{pickTeacher}</option>
                  {teachers.map((t) => {
                    const isAccredited = accreditedTeachersForSubject.includes(t.id);
                    return (
                      <option key={t.id} value={t.id}>
                        {t.lastName} {t.firstName} {isAccredited ? "★ Аккредитован" : ""} ({t.email})
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Lesson Type & Subgroup */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`${fieldId}-5`} className="text-xs font-semibold text-slate-700 block mb-1">Тип занятия:</label>
                  <select
                    id={`${fieldId}-5`}
                    value={newLessonType}
                    onChange={(e) => setNewLessonType(e.target.value as LessonType)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                  >
                    <option value="CLASS">Общеклассный (весь класс)</option>
                    <option value="SUBGROUP">Языковая подгруппа</option>
                    <option value="PROFILE">Профильный спецкурс</option>
                    <option value="INDIVIDUAL">Индивидуальный (ИУП)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor={`${fieldId}-6`} className="text-xs font-semibold text-slate-700 block mb-1">
                    {newLessonType === "INDIVIDUAL" ? "Ученик (ИУП):" : "Название подгруппы/профиля:"}
                  </label>
                  {newLessonType === "INDIVIDUAL" ? (
                    <select
                      id={`${fieldId}-6`}
                      value={newLessonStudentId}
                      onChange={(e) => setNewLessonStudentId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                    >
                      <option value="">Выберите ученика</option>
                      {classStudents.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.lastName} {st.firstName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      aria-label="Название подгруппы или профиля"
                      placeholder="Напр. Группа 1 (Advanced), Физ-Мат..."
                      value={newLessonSubgroup}
                      onChange={(e) => setNewLessonSubgroup(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                    />
                  )}
                </div>
              </div>

              {/* Quick Bell Slot Buttons */}
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Сетка звонков школы:</label>
                <div className="flex flex-wrap gap-1.5">
                  {GYMNASIUM_BELL_SLOTS.map((slot, i) => (
                    <button
                      type="button"
                      key={i}
                      onClick={() => {
                        setNewLessonStart(slot.start);
                        setNewLessonEnd(slot.end);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                        newLessonStart === slot.start && newLessonEnd === slot.end
                          ? "bg-primary text-white border-primary shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {slot.label} ({slot.start})
                    </button>
                  ))}
                </div>
              </div>

              {/* Time Start & End */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`${fieldId}-7`} className="text-xs font-semibold text-slate-700 block mb-1">Начало:</label>
                  <input
                    id={`${fieldId}-7`}
                    type="time"
                    value={newLessonStart}
                    onChange={(e) => setNewLessonStart(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                    required
                  />
                </div>
                <div>
                  <label htmlFor={`${fieldId}-8`} className="text-xs font-semibold text-slate-700 block mb-1">Окончание:</label>
                  <input
                    id={`${fieldId}-8`}
                    type="time"
                    value={newLessonEnd}
                    onChange={(e) => setNewLessonEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                    required
                  />
                </div>
              </div>

              {/* Room & Floor */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor={`${fieldId}-9`} className="text-xs font-semibold text-slate-700 block mb-1">Кабинет:</label>
                  <input
                    id={`${fieldId}-9`}
                    type="text"
                    value={newLessonRoom}
                    onChange={(e) => setNewLessonRoom(e.target.value)}
                    placeholder="305"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                    required
                  />
                </div>
                <div>
                  <label htmlFor={`${fieldId}-10`} className="text-xs font-semibold text-slate-700 block mb-1">Этаж:</label>
                  <input
                    id={`${fieldId}-10`}
                    type="number"
                    value={newLessonFloor}
                    onChange={(e) => setNewLessonFloor(parseInt(e.target.value, 10))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                    min={1}
                    max={5}
                  />
                </div>
              </div>

              {/* Collision Warnings */}
              {(() => {
                const teacherCol = checkTeacherCollision(newLessonTeacherId, selectedDate, newLessonStart, newLessonEnd);
                const roomCol = checkRoomCollision(newLessonRoom, selectedDate, newLessonStart, newLessonEnd);

                if (teacherCol.hasConflict) {
                  return (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
                      <Icon className="text-amber-600 text-sm" name="warning" />
                      <span>
                        Преподаватель уже ведет урок в этот слот в классе <strong>{teacherCol.conflictingGroup}</strong>
                      </span>
                    </div>
                  );
                }

                if (roomCol.hasConflict) {
                  return (
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-center gap-2">
                      <Icon className="text-amber-600 text-sm" name="warning" />
                      <span>
                        Кабинет {newLessonRoom} уже занят в этот слот классом <strong>{roomCol.conflictingGroup}</strong>
                      </span>
                    </div>
                  );
                }

                return null;
              })()}

              {/* Homework & Topic */}
              <div>
                <label htmlFor={`${fieldId}-11`} className="text-xs font-semibold text-slate-700 block mb-1">Тема и Домашнее задание:</label>
                <textarea
                  id={`${fieldId}-11`}
                  value={newLessonHw}
                  onChange={(e) => setNewLessonHw(e.target.value)}
                  placeholder="Параграф 14, номера 14.1–14.8..."
                  rows={2}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                />
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddLessonOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  Сохранить урок
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: SUBSTITUTE TEACHER */}
      {isSubModalOpen && selectedLessonForSub && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="glass-modal animate-modal-pop rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-800">Оформление замены преподавателя</h3>
              <button aria-label={t("modals.close")} onClick={() => setIsSubModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Предмет:</span>
                <span className="font-bold text-slate-800">{selectedLessonForSub.lesson.subject}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Время и Кабинет:</span>
                <span className="font-bold text-slate-800">
                  {selectedLessonForSub.lesson.startTime}–{selectedLessonForSub.lesson.endTime} • Каб.{" "}
                  {selectedLessonForSub.lesson.room}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Основной преподаватель:</span>
                <span className="font-bold text-slate-700">
                  {selectedLessonForSub.lesson.teacherName || getTeacherName(selectedLessonForSub.lesson.teacherId)}
                </span>
              </div>
            </div>

            <form onSubmit={handleSubmitSubstitute} className="space-y-4">
              <div>
                <label htmlFor={`${fieldId}-12`} className="text-xs font-semibold text-slate-700 block mb-1">
                  Преподаватель на замену:
                </label>
                <select
                  id={`${fieldId}-12`}
                  value={subTeacherId}
                  onChange={(e) => setSubTeacherId(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                  required
                >
                  <option value="">{pickTeacher}</option>
                  {teachers
                    .filter((t) => t.id !== selectedLessonForSub.lesson.teacherId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.lastName} {t.firstName} ({t.email})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${fieldId}-13`} className="text-xs font-semibold text-slate-700 block mb-1">Причина замены / Комментарий:</label>
                <input
                  id={`${fieldId}-13`}
                  type="text"
                  value={subComment}
                  onChange={(e) => setSubComment(e.target.value)}
                  placeholder="Замена по болезни / командировка"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsSubModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  Подтвердить замену
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD SUBJECT */}
      {isAddSubjectOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="glass-modal animate-modal-pop rounded-3xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-800">Добавить учебную дисциплину</h3>
              <button aria-label={t("modals.close")} onClick={() => setIsAddSubjectOpen(false)} className="text-slate-400 hover:text-slate-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubjectSubmit} className="space-y-4">
              <div>
                <label htmlFor={`${fieldId}-14`} className="text-xs font-semibold text-slate-700 block mb-1">Название предмета:</label>
                <input
                  id={`${fieldId}-14`}
                  type="text"
                  value={newSubjName}
                  onChange={(e) => setNewSubjName(e.target.value)}
                  placeholder="Напр. Робототехника / Теория познания (TOK)..."
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                  required
                />
              </div>

              <div>
                <label htmlFor={`${fieldId}-15`} className="text-xs font-semibold text-slate-700 block mb-1">Кафедра / Описание:</label>
                <textarea
                  id={`${fieldId}-15`}
                  value={newSubjDesc}
                  onChange={(e) => setNewSubjDesc(e.target.value)}
                  placeholder="Кафедра точных наук, электив для 10-11 классов"
                  rows={3}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-primary bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddSubjectOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
                >
                  Добавить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
