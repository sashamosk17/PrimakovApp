import { Icon } from "../components/ui/Icon";
import React, { useId, useState, useMemo } from "react";
import type { Story, StoryLike } from "../types";
import { StoryLikesDialog } from "../components/StoryLikesDialog";
import { useToast } from "../context/ToastContext";
import { useLanguage } from "../context/LanguageContext";

interface StoriesViewProps {
  stories: Story[];
  onCreateStory: (story: {
    title: string;
    description: string;
    imageUrl?: string;
    musicUrl?: string;
    linkUrl?: string;
    linkText?: string;
    expiresInDays?: number;
  }) => Promise<void>;
  onUpdateStory: (id: string, story: {
    title: string;
    description: string;
    imageUrl?: string;
    musicUrl?: string;
    linkUrl?: string;
    linkText?: string;
    expiresInDays?: number;
  }) => Promise<void>;
  onDeleteStory: (id: string) => Promise<void>;
  onLoadLikes: (id: string) => Promise<StoryLike[]>;
}

const PRESET_IMAGES = [
  { label: "Модель ООН", url: "https://images.unsplash.com/photo-1541872703-74c5e44368f9?auto=format&fit=crop&w=600&q=80" },
  { label: "Космос и наука", url: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=600&q=80" },
  { label: "Спорт и турниры", url: "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=600&q=80" },
  { label: "Кампус Раздоры", url: "https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=600&q=80" },
  { label: "Концерт и бал", url: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=600&q=80" },
];

export const StoriesView: React.FC<StoriesViewProps> = ({
  stories,
  onCreateStory,
  onUpdateStory,
  onDeleteStory,
  onLoadLikes,
}) => {
  const { showToast } = useToast();
  const { t, language } = useLanguage();
  const fieldId = useId();
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStory, setEditingStory] = useState<Story | null>(null);
  const [likesOf, setLikesOf] = useState<Story | null>(null);

  // Form State
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [musicUrl, setMusicUrl] = useState("");
  const [musicFailed, setMusicFailed] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkText, setLinkText] = useState(language === "en" ? "Learn More" : "Подробнее");
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const changeMusicUrl = (url: string) => {
    setMusicUrl(url);
    setMusicFailed(false);
  };

  const openCreateModal = () => {
    setEditingStory(null);
    setTitle("");
    setDescription("");
    setImageUrl("");
    changeMusicUrl("");
    setLinkUrl("");
    setLinkText(language === "en" ? "Learn More" : "Подробнее");
    setExpiresInDays(7);
    setIsModalOpen(true);
  };

  const openEditModal = (story: Story) => {
    setEditingStory(story);
    setTitle(story.title);
    setDescription(story.description);
    setImageUrl(story.imageUrl || "");
    changeMusicUrl(story.musicUrl || "");
    setLinkUrl(story.linkUrl || "");
    setLinkText(story.linkText || (language === "en" ? "Learn More" : "Подробнее"));
    setExpiresInDays(7);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingStory(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      showToast(language === "en" ? "Please fill in title and description" : "Заполните заголовок и описание", "error");
      return;
    }

    try {
      setIsSubmitting(true);
      if (editingStory) {
        await onUpdateStory(editingStory.id, {
          title: title.trim(),
          description: description.trim(),
          imageUrl: imageUrl.trim() || undefined,
          // Пустая строка убирает трек, отсутствие поля его оставило бы
          musicUrl: musicUrl.trim(),
          linkUrl: linkUrl.trim() || undefined,
          linkText: linkText.trim() || undefined,
          expiresInDays,
        });
        showToast(language === "en" ? "Story updated successfully" : "История успешно обновлена", "success");
      } else {
        await onCreateStory({
          title: title.trim(),
          description: description.trim(),
          imageUrl: imageUrl.trim() || undefined,
          musicUrl: musicUrl.trim() || undefined,
          linkUrl: linkUrl.trim() || undefined,
          linkText: linkText.trim() || undefined,
          expiresInDays,
        });
        showToast(language === "en" ? "Story published to mobile app" : "История успешно опубликована в приложении", "success");
      }
      closeModal();
    } catch (err: any) {
      showToast(err.message || (language === "en" ? "Error saving story" : "Ошибка сохранения истории"), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, storyTitle: string) => {
    if (confirm(language === "en" ? `Delete story "${storyTitle}"?` : `Удалить историю "${storyTitle}"?`)) {
      try {
        await onDeleteStory(id);
        showToast(language === "en" ? "Story deleted" : "История удалена", "info");
      } catch (err: any) {
        showToast(err.message || (language === "en" ? "Error deleting story" : "Ошибка удаления"), "error");
      }
    }
  };

  const filtered = useMemo(() => {
    if (!searchQuery) return stories;
    const q = searchQuery.toLowerCase();
    return stories.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        (s.linkText && s.linkText.toLowerCase().includes(q))
    );
  }, [stories, searchQuery]);

  return (
    <div className="space-y-8 pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-3xl font-extrabold text-on-surface font-display tracking-tight flex items-center gap-3">
            <Icon className="text-primary text-3xl" name="auto_stories" />
            {t("stories.title")}
          </h3>
          <p className="text-xs text-secondary mt-1">
            {t("stories.subtitle")}
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="flex items-center gap-2 px-5 py-3 bg-primary hover:bg-primary-container text-white font-bold rounded-2xl text-xs shadow-md shadow-primary/25 cursor-pointer transition-all hover:scale-[1.02]"
        >
          <Icon className="text-base" name="add_circle" />
          {t("stories.addStory")}
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex justify-between items-center bg-surface-container-lowest p-4 rounded-2xl border border-slate-100 shadow-xs">
        <div className="relative w-80">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("stories.search")}
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium"
          />
          <Icon className="absolute left-2.5 top-2.5 text-slate-400 text-sm" name="search" />
        </div>

        <div className="text-xs text-slate-500 font-medium">
          {language === "en" ? `Total stories: ${filtered.length}` : `Всего историй: ${filtered.length}`}
        </div>
      </div>

      {/* Stories Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white p-12 rounded-3xl border border-slate-100 text-center text-slate-400 text-xs">
          {language === "en" ? "No stories found. Create the first story for students!" : "Истории не найдены. Создайте первую историю для учеников!"}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((s) => {
            const isExpired = new Date(s.expiresAt) < new Date();
            const expiresFormatted = new Date(s.expiresAt).toLocaleDateString(language === "en" ? "en-US" : "ru-RU", {
              day: "numeric",
              month: "short",
            });

            return (
              <div
                key={s.id}
                className="bg-surface-container-lowest rounded-3xl border border-slate-100 shadow-xs overflow-hidden hover:shadow-lg transition-all flex flex-col group relative"
              >
                {/* Visual Thumbnail */}
                <div className="h-44 bg-slate-900 relative overflow-hidden flex items-center justify-center">
                  {s.imageUrl ? (
                    <img
                      src={s.imageUrl}
                      alt={s.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-red-950 via-red-900 to-slate-900 flex items-center justify-center">
                      <Icon className="text-white/30 text-5xl" name="school" />
                    </div>
                  )}

                  {/* Badges */}
                  <div className="absolute top-3 left-3 flex gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-md ${
                        isExpired
                          ? "bg-slate-900/80 text-slate-400"
                          : "bg-emerald-600/90 text-white shadow-sm"
                      }`}
                    >
                      {isExpired ? (language === "en" ? "Archived" : "Архив") : (language === "en" ? "Active" : "Активна")}
                    </span>
                  </div>

                  <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md text-white text-[11px] font-semibold">
                    <Icon className="text-xs" name="visibility" />
                    <output aria-label={language === "en" ? "Views" : "Просмотры"}>{s.viewCount ?? 0}</output>
                  </div>
                </div>

                {/* Content */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <h4 className="font-bold text-sm text-on-surface line-clamp-2 leading-snug">
                      {s.title}
                    </h4>
                    <p className="text-xs text-secondary mt-1.5 line-clamp-3 leading-relaxed">
                      {s.description}
                    </p>
                  </div>

                  {s.musicUrl && (
                    <span className="self-start flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Icon className="text-sm text-primary" name="music_note" />
                      {t("stories.hasMusic")}
                    </span>
                  )}

                  {/* Link Preview if exists */}
                  {s.linkUrl && (
                    <div className="p-2.5 bg-red-50/70 border border-red-100 rounded-xl flex items-center justify-between text-xs text-red-950">
                      <div className="flex items-center gap-2 overflow-hidden">
                        <Icon className="text-primary text-sm flex-shrink-0" name="link" />
                        <span className="truncate font-semibold">
                          {s.linkText || (language === "en" ? "Learn More" : "Подробнее")}
                        </span>
                      </div>
                      <a
                        href={s.linkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-primary hover:underline flex items-center gap-0.5 flex-shrink-0"
                      >
                        {language === "en" ? "Open" : "Перейти"}
                        <Icon className="text-[12px]" name="open_in_new" />
                      </a>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setLikesOf(s)}
                    className="self-start flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 hover:bg-red-50 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
                  >
                    <Icon className="text-sm text-primary" name="favorite" />
                    {t("stories.likes")}: {s.likeCount ?? 0}
                    <span className="sr-only">. {t("stories.showLikes")}: {s.title}</span>
                  </button>

                  {/* Expiration date & actions */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span className="flex items-center gap-1">
                      <Icon className="text-xs" name="schedule" />
                      {language === "en" ? `until ${expiresFormatted}` : `до ${expiresFormatted}`}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openEditModal(s)}
                        className="p-1.5 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
                        title={t("stories.edit")}
                      >
                        <Icon className="text-sm" name="edit" />
                      </button>
                      <button
                        onClick={() => handleDelete(s.id, s.title)}
                        className="p-1.5 hover:bg-red-50 text-slate-400 hover:text-red-700 rounded-lg transition-colors cursor-pointer"
                        title={t("stories.delete")}
                      >
                        <Icon className="text-sm" name="delete" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {likesOf && <StoryLikesDialog story={likesOf} onLoad={onLoadLikes} onClose={() => setLikesOf(null)} />}

      {/* Modal Create / Edit Story */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white rounded-3xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 md:p-8 shadow-2xl space-y-6">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div>
                <h4 className="text-xl font-bold font-headline text-slate-900">
                  {editingStory ? (language === "en" ? "Edit Story" : "Редактировать историю") : (language === "en" ? "New Story for Students" : "Новая история для гимназистов")}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {language === "en" ? "Story will appear in the carousel on the mobile app home screen" : "История появится в карусели на главном экране мобильного приложения"}
                </p>
              </div>
              <button aria-label={t("modals.close")}
                onClick={closeModal}
                className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100"
              >
                <Icon className="" name="close" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Title */}
              <div>
                <label htmlFor={`${fieldId}-1`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  {t("stories.titleField")} *
                </label>
                <input
                  id={`${fieldId}-1`}
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={language === "en" ? "e.g. 30th Anniversary Model UN Conference" : "Например: 30-я юбилейная конференция Модель ООН"}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-medium"
                />
              </div>

              {/* Description */}
              <div>
                <label htmlFor={`${fieldId}-2`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  {t("stories.descField")} *
                </label>
                <textarea
                  id={`${fieldId}-2`}
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={language === "en" ? "Brief announcement or important highlight displayed on the story card..." : "Короткий анонс или важная информация, которая отображается на карточке сторис..."}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-normal leading-relaxed"
                />
              </div>

              {/* Image URL & Presets */}
              <div>
                <label htmlFor={`${fieldId}-3`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  {t("stories.imageUrl")}
                </label>
                <input
                  id={`${fieldId}-3`}
                  type="url"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder={language === "en" ? "https://... or choose a preset below" : "https://... или выберите пресет ниже"}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
                />

                <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className="text-[10px] text-slate-400 py-1 mr-1">{language === "en" ? "Quick presets:" : "Быстрые пресеты:"}</span>
                  {PRESET_IMAGES.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setImageUrl(p.url)}
                      className={`text-[10px] px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-all ${
                        imageUrl === p.url
                          ? "bg-primary text-white border-primary"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Music */}
              <div>
                <label htmlFor={`${fieldId}-7`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  {t("stories.musicUrl")}
                </label>
                <input
                  id={`${fieldId}-7`}
                  type="url"
                  pattern="https://.+"
                  title={t("stories.musicHint")}
                  aria-describedby={`${fieldId}-7-hint`}
                  value={musicUrl}
                  onChange={(e) => changeMusicUrl(e.target.value)}
                  placeholder="https://.../track.mp3"
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
                />
                <p id={`${fieldId}-7-hint`} className="text-[11px] text-slate-500 mt-1">{t("stories.musicHint")}</p>
                {/^https:\/\/.+/.test(musicUrl.trim()) && (
                  <audio
                    controls
                    preload="none"
                    src={musicUrl.trim()}
                    aria-label={t("stories.musicPreview")}
                    onError={() => setMusicFailed(true)}
                    className="w-full h-10 mt-2"
                  />
                )}
                {musicFailed && <p role="alert" className="text-xs text-red-700 mt-1">{t("stories.musicError")}</p>}
              </div>

              {/* Link Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label htmlFor={`${fieldId}-4`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    {t("stories.linkUrl")}
                  </label>
                  <input
                    id={`${fieldId}-4`}
                    type="url"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://primakov.school/..."
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
                  />
                </div>

                <div>
                  <label htmlFor={`${fieldId}-5`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    {t("stories.linkText")}
                  </label>
                  <input
                    id={`${fieldId}-5`}
                    type="text"
                    value={linkText}
                    onChange={(e) => setLinkText(e.target.value)}
                    placeholder={language === "en" ? "Learn More / Apply Now" : "Подробнее / Подать заявку"}
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-medium"
                  />
                </div>
              </div>

              {/* Expiry Days */}
              <div>
                <label htmlFor={`${fieldId}-6`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                  {language === "en" ? "Story Expiration Period" : "Срок действия истории"}
                </label>
                <select
                  id={`${fieldId}-6`}
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value))}
                  className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-medium cursor-pointer"
                >
                  <option value={1}>{language === "en" ? "1 day (urgent update)" : "1 день (срочный анонс)"}</option>
                  <option value={3}>{language === "en" ? "3 days" : "3 дня"}</option>
                  <option value={7}>{language === "en" ? "7 days (standard week)" : "7 дней (стандартная неделя)"}</option>
                  <option value={14}>{language === "en" ? "14 days (two weeks)" : "14 дней (две недели)"}</option>
                  <option value={30}>{language === "en" ? "30 days (month)" : "30 дней (месяц)"}</option>
                </select>
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  {language === "en" ? "Cancel" : "Отмена"}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-primary hover:bg-primary-container text-white font-bold text-xs rounded-xl shadow-md shadow-primary/25 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting
                    ? (language === "en" ? "Saving..." : "Сохранение...")
                    : editingStory
                    ? (language === "en" ? "Save Changes" : "Сохранить изменения")
                    : t("stories.save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

