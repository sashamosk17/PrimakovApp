import { useDraft } from "../../app/useDraft";
import { Icon } from "../../components/ui/Icon";
import React, { useId, useState, useMemo } from "react";
import type { Announcement } from "../../types";
import { useLanguage } from "../../context/LanguageContext";
import { useToast } from "../../context/ToastContext";
import type { Translation } from "./api";
import { AudienceFields } from "./AudienceFields";
import { audienceSummary, everyone, formatDay, schoolToday, type Audience } from "./audience";

interface AnnouncementsViewProps {
  announcements: Announcement[];
  classes: string[];
  isDemoMode: boolean;
  onCreateAnnouncement: (title: string, category: string, content: string, audience: Audience, english: Translation) => Promise<void>;
  onUpdateAnnouncement?: (id: string, title: string, category: string, content: string, audience: Audience, english: Translation) => Promise<void>;
  onDeleteAnnouncement?: (id: string) => Promise<void>;
}

export const AnnouncementsView: React.FC<AnnouncementsViewProps> = ({
  announcements,
  classes,
  isDemoMode,
  onCreateAnnouncement,
  onUpdateAnnouncement,
  onDeleteAnnouncement,
}) => {
  const { t, language } = useLanguage();
  const fieldId = useId();
  const { showToast } = useToast();
  const { title, setTitle, category, setCategory, content, setContent, resetDraft,
    titleEn, setTitleEn, contentEn, setContentEn,
    roles, classes: draftClasses, expiresOn, setAudience } = useDraft();
  const audience = { roles, classes: draftClasses, expiresOn };
  const [searchQuery, setSearchQuery] = useState("");

  // Editing state
  const [editingAnnouncement, setEditingAnnouncement] = useState<Announcement | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editEnglish, setEditEnglish] = useState<Translation>({ titleEn: "", contentEn: "" });
  const [editAudience, setEditAudience] = useState<Audience>(everyone);
  const [isUpdating, setIsUpdating] = useState(false);

  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishing || !title.trim() || !content.trim()) return;
    setPublishing(true);
    setPublishError("");
    try {
      await onCreateAnnouncement(title, category, content, audience, { titleEn, contentEn });
      showToast(isDemoMode ? "Объявление добавлено в демо" : "Объявление успешно опубликовано", "success");
      resetDraft();
    } catch {
      setPublishError("Публикация не подтверждена. Проверьте список объявлений перед повторной отправкой.");
    } finally {
      setPublishing(false);
    }
  };

  const openEditModal = (a: Announcement) => {
    setEditingAnnouncement(a);
    setEditTitle(a.title);
    setEditCategory(a.category);
    setEditContent(a.content);
    setEditEnglish({ titleEn: a.titleEn ?? "", contentEn: a.contentEn ?? "" });
    setEditAudience({ roles: a.audienceRoles ?? [], classes: a.audienceClasses ?? [], expiresOn: a.expiresOn ?? "" });
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAnnouncement || !onUpdateAnnouncement) return;
    try {
      setIsUpdating(true);
      await onUpdateAnnouncement(editingAnnouncement.id, editTitle, editCategory, editContent, editAudience, editEnglish);
      showToast("Объявление успешно обновлено", "success");
      setEditingAnnouncement(null);
    } catch (err: any) {
      showToast(err.message || "Ошибка обновления", "error");
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async (id: string, annTitle: string) => {
    if (confirm(`Удалить объявление "${annTitle}"?`)) {
      if (onDeleteAnnouncement) {
        await onDeleteAnnouncement(id);
        showToast("Объявление удалено", "info");
      }
    }
  };

  const filtered = useMemo(() => {
    if (!searchQuery) return announcements;
    const q = searchQuery.toLowerCase();
    return announcements.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [announcements, searchQuery]);

  return (
    <div className="space-y-8 pb-12">
      <div>
        <h3 className="text-3xl font-extrabold text-on-surface font-display tracking-tight flex items-center gap-3">
          <Icon className="text-primary text-3xl" name="campaign" />
          {t("ann.title")}
        </h3>
        <p className="text-xs text-secondary mt-0.5">
          {t("ann.subtitle")}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Create form */}
        <div className="lg:col-span-5 bg-surface-container-lowest p-6 rounded-3xl border border-slate-100 shadow-xs h-fit">
          <h4 className="text-base font-bold font-headline mb-4 flex items-center gap-2">
            <Icon className="text-primary text-lg" name="campaign" />
            {t("ann.new")}
          </h4>

          <form onSubmit={handleSubmit}>
            <fieldset disabled={publishing} className="space-y-4 min-w-0">
            <div>
              <label htmlFor={`${fieldId}-1`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Заголовок
              </label>
              <input
                id={`${fieldId}-1`}
                type="text"
                name="title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Например: Праздничный концерт ко Дню Гимназии"
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium"
              />
            </div>

            <div>
              <label htmlFor={`${fieldId}-7`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Заголовок на английском
              </label>
              <input
                id={`${fieldId}-7`}
                type="text"
                name="titleEn"
                maxLength={255}
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="Английский заголовок — необязательно"
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium"
              />
            </div>

              <div>
                <label htmlFor={`${fieldId}-2`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  {t("ann.category")}
                </label>
                <select
                  id={`${fieldId}-2`}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium cursor-pointer"
                >
                  <option value="Кампус">Кампус</option>
                  <option value="Учеба">Учеба</option>
                  <option value="Персонал">Персонал</option>
                  <option value="Мероприятия">Мероприятия</option>
                  <option value="Олимпиады">Олимпиады</option>
                  <option value="IB World School">IB World School</option>
                </select>
              </div>

            <AudienceFields value={audience} classes={classes} minDate={schoolToday()} onChange={setAudience} />

            <div>
              <label htmlFor={`${fieldId}-3`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Текст объявления
              </label>
              <textarea
                id={`${fieldId}-3`}
                name="content"
                required
                rows={4}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Подробная информация для гимназистов, время и место проведения..."
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-body leading-relaxed"
              />
            </div>

            <div>
              <label htmlFor={`${fieldId}-8`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Текст на английском
              </label>
              <textarea
                id={`${fieldId}-8`}
                name="contentEn"
                rows={4}
                value={contentEn}
                onChange={(e) => setContentEn(e.target.value)}
                placeholder="Без перевода покажем русский текст"
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-body leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={publishing}
              className="w-full py-2.5 bg-primary text-white font-bold rounded-xl text-xs hover:bg-primary-container transition-all shadow-md shadow-primary/20 cursor-pointer"
            >
              {publishing ? "Публикация…" : t("ann.publishBtn")}
            </button>
            </fieldset>
            {publishError && <p role="alert" className="mt-3 text-xs text-red-700">{publishError}</p>}
          </form>
        </div>

        {/* Announcements List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
            <h4 className="text-base font-bold font-headline text-on-surface">
              {t("ann.published")} ({filtered.length})
            </h4>

            {/* Quick search input */}
            <div className="relative w-64 max-w-full">
              <input
                type="text"
                aria-label={language === "en" ? "Find an announcement" : "Поиск объявления"}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по объявлениям..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium"
              />
              <Icon className="absolute left-2 inset-y-0 my-auto text-slate-400 text-sm" name="search" />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white p-12 rounded-3xl border border-slate-100 text-center text-slate-400 text-xs">
              Объявления не найдены
            </div>
          ) : (
            filtered.map((a) => (
              <div
                key={a.id}
                className="bg-surface-container-lowest p-5 rounded-3xl border border-slate-100 shadow-xs space-y-2 hover:shadow-md transition-shadow relative group"
              >
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-primary text-[10px] font-black uppercase tracking-wider">
                      {a.category}
                    </span>
                    {a.expired && (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-wider">
                        {language === "en" ? "Expired" : "Истекло"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-slate-400">
                      {new Date(a.publishedAt).toLocaleDateString("ru-RU")}
                    </span>

                    {onUpdateAnnouncement && (
                      <button
                        onClick={() => openEditModal(a)}
                        title="Редактировать объявление"
                        className="p-1 hover:bg-slate-100 text-slate-400 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
                      >
                        <Icon className="text-sm" name="edit" />
                      </button>
                    )}

                    {onDeleteAnnouncement && (
                      <button
                        onClick={() => handleDelete(a.id, a.title)}
                        title={t("ann.delete")}
                        className="p-1 hover:bg-red-50 text-slate-400 hover:text-red-700 rounded-lg transition-colors cursor-pointer"
                      >
                        <Icon className="text-sm" name="delete" />
                      </button>
                    )}
                  </div>
                </div>

                <h5 className="font-bold text-sm text-on-surface">{a.title}</h5>
                <p className="text-xs text-secondary leading-relaxed whitespace-pre-line">{a.content}</p>
                <p className="text-[11px] text-slate-500">
                  {language === "en" ? "Audience: " : "Кто видит: "}
                  {audienceSummary(a.audienceRoles ?? [], a.audienceClasses ?? [], language)}
                  {a.expiresOn && (language === "en" ? " · until " : " · до ") + formatDay(a.expiresOn)}
                </p>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Edit Announcement Modal */}
      {editingAnnouncement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl w-full max-w-lg max-h-[92dvh] overflow-y-auto p-4 md:p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <h4 className="text-lg font-bold font-headline text-slate-900">
                Редактировать объявление
              </h4>
              <button aria-label={t("modals.close")}
                onClick={() => setEditingAnnouncement(null)}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100"
              >
                <Icon className="" name="close" />
              </button>
            </div>

            <form onSubmit={handleUpdate} className="space-y-4">
              <div>
                <label htmlFor={`${fieldId}-4`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Заголовок
                </label>
                <input
                  id={`${fieldId}-4`}
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium"
                />
              </div>

            <div>
              <label htmlFor={`${fieldId}-9`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Заголовок на английском
              </label>
              <input
                id={`${fieldId}-9`}
                type="text"
                name="titleEn"
                maxLength={255}
                value={editEnglish.titleEn}
                onChange={(e) => setEditEnglish({ ...editEnglish, titleEn: e.target.value })}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium"
              />
            </div>

              <div>
                <label htmlFor={`${fieldId}-5`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Категория
                </label>
                <select
                  id={`${fieldId}-5`}
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-medium"
                >
                  <option value="Кампус">Кампус</option>
                  <option value="Учеба">Учеба</option>
                  <option value="Персонал">Персонал</option>
                  <option value="Мероприятия">Мероприятия</option>
                  <option value="Олимпиады">Олимпиады</option>
                  <option value="IB World School">IB World School</option>
                </select>
              </div>

              <div>
                <label htmlFor={`${fieldId}-6`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  Содержание
                </label>
                <textarea
                  id={`${fieldId}-6`}
                  required
                  rows={5}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-body leading-relaxed"
                />
              </div>

            <div>
              <label htmlFor={`${fieldId}-10`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                Текст на английском
              </label>
              <textarea
                id={`${fieldId}-10`}
                name="contentEn"
                rows={5}
                value={editEnglish.contentEn}
                onChange={(e) => setEditEnglish({ ...editEnglish, contentEn: e.target.value })}
                placeholder="Без перевода покажем русский текст"
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary font-body leading-relaxed"
              />
            </div>

              <AudienceFields value={editAudience} classes={classes} onChange={setEditAudience} />

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingAnnouncement(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-5 py-2 bg-primary hover:bg-primary-container text-white font-bold text-xs rounded-xl shadow-md shadow-primary/20 cursor-pointer disabled:opacity-50"
                >
                  {isUpdating ? "Сохранение..." : "Сохранить изменения"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
