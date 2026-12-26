import { useEffect, useState } from "react";
import { getFriendlyErrorMessage } from "../api/client";
import { useLanguage } from "../context/LanguageContext";
import type { Story, StoryLike } from "../types";
import { Dialog } from "./ui/Dialog";
import { Icon } from "./ui/Icon";

interface Props {
  story: Story;
  onLoad: (storyId: string) => Promise<StoryLike[]>;
  onClose: () => void;
}

const ROLE_KEYS: Record<string, string> = {
  STUDENT: "stories.roleStudent",
  TEACHER: "stories.roleTeacher",
  STAFF: "stories.roleStaff",
  ADMIN: "stories.roleAdmin",
  SUPERADMIN: "stories.roleAdmin",
};

/** Кто поставил лайк истории (BE-265). */
export function StoryLikesDialog({ story, onLoad, onClose }: Props) {
  const { t, language } = useLanguage();
  const [likes, setLikes] = useState<StoryLike[]>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    onLoad(story.id).then(
      data => { if (active) setLikes(data); },
      err => { if (active) setError(getFriendlyErrorMessage(err)); },
    );
    return () => { active = false; };
    // Список загружается при открытии и по кнопке «Повторить», а не при каждой перерисовке страницы
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [story.id, attempt]);

  const retry = () => {
    setError(undefined);
    setAttempt(n => n + 1);
  };
  const describe = (like: StoryLike) => like.groupName || (ROLE_KEYS[like.role] ? t(ROLE_KEYS[like.role]) : like.role);
  const formatDate = (value: string) => new Date(value).toLocaleString(language === "en" ? "en-US" : "ru-RU", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Moscow",
  });

  return (
    <Dialog titleId="story-likes-title" onDismiss={onClose}>
      <div className="glass-modal rounded-3xl p-4 sm:p-6 w-[26rem] max-w-full space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="story-likes-title" className="font-bold text-base text-slate-800">
              {t("stories.likes")}{likes ? `: ${likes.length}` : ""}
            </h3>
            <p className="text-xs text-slate-600 mt-1 break-words">{story.title}</p>
          </div>
          <button type="button" aria-label={t("modals.close")} onClick={onClose}
            className="p-2 text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer">
            <Icon name="close" />
          </button>
        </div>
        {error ? (
          <div role="alert" className="p-3 rounded-xl bg-red-50 text-red-800 text-xs flex flex-wrap items-center justify-between gap-2">
            {error}
            <button type="button" onClick={retry} className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer bg-red-100">
              {language === "en" ? "Retry" : "Повторить"}
            </button>
          </div>
        ) : !likes ? (
          <p role="status" className="py-6 text-center text-xs text-slate-600">{t("stories.likesLoading")}</p>
        ) : likes.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-600">{t("stories.noLikes")}</p>
        ) : (
          <ul className="max-h-[60dvh] overflow-y-auto divide-y divide-slate-100" tabIndex={0} aria-labelledby="story-likes-title">
            {likes.map(like => (
              <li key={like.userId} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0">
                  <span className="block font-semibold text-slate-800 break-words">{like.lastName} {like.firstName}</span>
                  <span className="text-slate-600">{describe(like)}</span>
                </span>
                <time dateTime={like.likedAt} className="shrink-0 text-slate-600">{formatDate(like.likedAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
