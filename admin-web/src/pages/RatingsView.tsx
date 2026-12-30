import { Icon } from "../components/ui/Icon";
import { formalName } from "../features/users/names";
import React, { useState, useMemo } from "react";
import type { TeacherRating, User } from "../types";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { ratingsCountLabel, summarizeTeachers } from "../features/ratings/summary";

interface RatingsViewProps {
  ratings: TeacherRating[];
  teachers?: User[];
  allUsers?: User[];
  onModerateRating?: (id: string, status: "APPROVED" | "HIDDEN") => Promise<void>;
  onDeleteRating?: (id: string) => Promise<void>;
}

export const RatingsView: React.FC<RatingsViewProps> = ({
  ratings,
  teachers = [],
  allUsers = [],
  onModerateRating,
  onDeleteRating,
}) => {
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const [selectedTeacher, setSelectedTeacher] = useState<string>("ALL");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [minRating, setMinRating] = useState<number>(0);

  const getTeacherName = (teacherId: string) => {
    const t = teachers.find((teach) => teach.id === teacherId);
    if (t) return formalName(t);
    return teacherId.slice(0, 8);
  };

  const getAuthorDisplay = (userId: string) => {
    const u = allUsers.find((user) => user.id === userId);
    if (u) {
      if (u.groupName) return `${u.firstName} ${u.lastName} (${u.groupName})`;
      return `${u.firstName} ${u.lastName}`;
    }
    return `Ученик (${userId.slice(0, 6)})`;
  };

  const filtered = useMemo(() => {
    return ratings.filter((r) => {
      if (selectedTeacher !== "ALL" && r.teacherId !== selectedTeacher) return false;
      if (selectedStatus !== "ALL" && (r.status || "APPROVED") !== selectedStatus) return false;
      if (minRating > 0 && r.value < minRating) return false;
      return true;
    });
  }, [ratings, selectedTeacher, selectedStatus, minRating]);

  const summaries = useMemo(() => summarizeTeachers(ratings), [ratings]);
  const formatAverage = (value: number) =>
    value.toLocaleString(language === "en" ? "en-US" : "ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const handleModerate = async (id: string, status: "APPROVED" | "HIDDEN") => {
    if (onModerateRating) {
      await onModerateRating(id, status);
      showToast(status === "APPROVED" ? "Отзыв опубликован" : "Отзыв скрыт от общего доступа", "info");
    }
  };

  const handleDelete = async (id: string) => {
    if (confirm("Удалить данный отзыв безвозвратно?")) {
      if (onDeleteRating) {
        await onDeleteRating(id);
        showToast("Отзыв удален", "success");
      }
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Title */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-3xl font-extrabold text-on-surface font-display tracking-tight">
            {t("ratings.title")}
          </h3>
          <p className="text-xs text-secondary mt-0.5">
            {t("ratings.scaleNote")} • {t("ratings.total")}: {ratings.length}
          </p>
        </div>
      </div>

      {summaries.length > 0 && (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {summaries.map(({ teacherId, average, count }) => (
            <li key={teacherId}>
              <button
                type="button"
                aria-pressed={selectedTeacher === teacherId}
                onClick={() => setSelectedTeacher(selectedTeacher === teacherId ? "ALL" : teacherId)}
                className="w-full h-full text-left bg-surface-container-lowest p-4 rounded-3xl shadow-xs border border-slate-100 aria-pressed:border-primary cursor-pointer"
              >
                <span className="block text-sm font-semibold text-on-surface">
                  {ratings.find((r) => r.teacherId === teacherId)?.teacherName || getTeacherName(teacherId)}
                </span>
                <span className="block mt-1">
                  <span className="text-2xl font-extrabold text-on-surface font-display">★ {formatAverage(average)}</span>
                  <span className="ml-1.5 text-xs font-medium text-slate-500">{t("ratings.outOf5")}</span>
                </span>
                <span className="block text-xs text-slate-500">{ratingsCountLabel(count, language)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Filter Bar */}
      <div className="bg-surface-container-lowest p-4 rounded-3xl shadow-xs border border-slate-100 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Teacher selector */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase">
              {t("ratings.teacher")}:
            </span>
            <select
              aria-label={t("ratings.teacher")}
              value={selectedTeacher}
              onChange={(e) => setSelectedTeacher(e.target.value)}
              className="bg-transparent border-none text-xs font-bold text-on-surface focus:ring-0 focus:outline-none cursor-pointer"
            >
              <option value="ALL">{t("ratings.filterTeacher")}</option>
              {teachers.map((teach) => (
                <option key={teach.id} value={teach.id}>
                  {formalName(teach)}
                </option>
              ))}
              {/* Оценённый учитель не из списка: без пункта выбор по карточке не виден в фильтре. */}
              {summaries.filter(({ teacherId }) => !teachers.some((teach) => teach.id === teacherId)).map(({ teacherId }) => (
                <option key={teacherId} value={teacherId}>
                  {ratings.find((r) => r.teacherId === teacherId)?.teacherName || getTeacherName(teacherId)}
                </option>
              ))}
            </select>
          </div>

          {/* Status filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase">
              {t("ratings.status")}:
            </span>
            <select
              aria-label={t("ratings.status")}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="bg-transparent border-none text-xs font-bold text-on-surface focus:ring-0 focus:outline-none cursor-pointer"
            >
              <option value="ALL">Все статусы</option>
              <option value="APPROVED">Одобренные (Approved)</option>
              <option value="HIDDEN">Скрытые (Hidden)</option>
            </select>
          </div>

          {/* Star Rating filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase">
              Оценка:
            </span>
            <select
              aria-label={t("ratings.score")}
              value={minRating}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="bg-transparent border-none text-xs font-bold text-on-surface focus:ring-0 focus:outline-none cursor-pointer"
            >
              <option value={0}>{t("ratings.allRatings")}</option>
              <option value={4}>{t("ratings.from4")}</option>
              <option value={3}>{t("ratings.from3")}</option>
            </select>
          </div>
        </div>

        <span className="text-xs text-slate-400 font-medium">
          Отобрано: <strong className="text-on-surface">{filtered.length}</strong>
        </span>
      </div>

      {/* Ratings Table */}
      <div className="bg-surface-container-lowest rounded-3xl shadow-xs border border-slate-100 overflow-hidden">
        <table className="stack-table w-full text-left">
          <thead className="text-[10px] uppercase font-bold text-slate-400 tracking-wider bg-slate-50/50 border-b border-slate-100">
            <tr>
              <th className="py-3.5 px-4 xl:px-6">{t("ratings.teacher")}</th>
              <th className="py-3.5 px-4">{t("ratings.author")}</th>
              <th className="py-3.5 px-4">{t("ratings.score")}</th>
              <th className="py-3.5 px-4">{t("ratings.comment")}</th>
              <th className="py-3.5 px-4">{t("ratings.status")}</th>
              <th className="py-3.5 px-4 xl:px-6 text-right">Модерация</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400">
                  Рейтинги по выбранным критериям отсутствуют
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const status = r.status || "APPROVED";
                return (
                  <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-4 px-4 xl:px-6">
                      <div className="font-bold text-on-surface">
                        {r.teacherName || getTeacherName(r.teacherId)}
                      </div>
                    </td>

                    <td className="py-4 px-4 font-medium text-slate-700">
                      {r.userName || getAuthorDisplay(r.userId)}
                    </td>

                    <td className="py-4 px-4">
                      <span className={`px-2.5 py-0.5 rounded-full font-bold border text-[11px] ${
                        r.value >= 4
                          ? "bg-green-50 text-green-800 border-green-200"
                          : r.value >= 3
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-red-50 text-red-800 border-red-200"
                      }`}>
                        ★ {r.value} {t("ratings.outOf5")}
                      </span>
                    </td>

                    <td className="py-4 px-4 text-slate-700 max-w-sm leading-relaxed">
                      {r.comment ? (
                        <span>«{r.comment}»</span>
                      ) : (
                        <span className="text-slate-400 italic">Без текстового отзыва</span>
                      )}
                    </td>

                    <td className="py-4 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        status === "APPROVED"
                          ? "bg-green-50 text-green-700"
                          : status === "HIDDEN"
                          ? "bg-slate-100 text-slate-500"
                          : "bg-amber-50 text-amber-700"
                      }`}>
                        {status === "APPROVED" ? "Одобрен" : status === "HIDDEN" ? "Скрыт" : "На проверке"}
                      </span>
                    </td>

                    <td className="py-4 px-4 xl:px-6 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {status !== "APPROVED" && (
                          <button
                            onClick={() => handleModerate(r.id, "APPROVED")}
                            title={t("ratings.approve")}
                            className="px-2.5 py-1 bg-green-50 hover:bg-green-100 text-green-700 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                          >
                            ✓ Одобрить
                          </button>
                        )}

                        {status !== "HIDDEN" && (
                          <button
                            onClick={() => handleModerate(r.id, "HIDDEN")}
                            title={t("ratings.hide")}
                            className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                          >
                            Скрыть
                          </button>
                        )}

                        <button
                          onClick={() => handleDelete(r.id)}
                          title={t("ratings.delete")}
                          className="p-1 text-slate-400 hover:text-red-700 transition-colors rounded-lg hover:bg-slate-100 cursor-pointer"
                        >
                          <Icon className="text-base" name="delete" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
