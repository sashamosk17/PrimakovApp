import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext";

/** Совпадает с MAX_STORY_MUSIC_BYTES на сервере: большой файл не отправляем впустую. */
const MAX_BYTES = 10 * 1024 * 1024;

/** Код ответа сервера → ключ перевода. */
const UPLOAD_ERRORS: Record<string, string> = {
  PAYLOAD_TOO_LARGE: "stories.musicTooLarge",
  UNSUPPORTED_AUDIO: "stories.musicUnsupported",
  UPLOAD_NOT_CONFIGURED: "stories.musicNotConfigured",
  STORAGE_FULL: "stories.musicStorageFull",
  RATE_LIMIT_EXCEEDED: "stories.musicRateLimit",
};

/** nginx отвечает 413 без JSON, поэтому статус проверяется отдельно от кода. */
function uploadErrorKey(error: unknown): string {
  const response = (error as { response?: { status?: number; data?: { error?: { code?: string } } } }).response;
  if (response?.status === 413) return "stories.musicTooLarge";
  return UPLOAD_ERRORS[response?.data?.error?.code ?? ""] ?? "stories.musicUploadFailed";
}

interface StoryMusicFieldProps {
  value: string;
  onChange: (url: string) => void;
  onUpload: (file: File) => Promise<string>;
  /** Пока файл загружается, форму сохранять нельзя: история ушла бы без трека. */
  onUploadingChange: (uploading: boolean) => void;
}

export function StoryMusicField({ value, onChange, onUpload, onUploadingChange }: StoryMusicFieldProps) {
  const { t } = useLanguage();
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [failedUrl, setFailedUrl] = useState("");
  // Форму могли закрыть, пока файл загружался: поздний ответ не должен попасть в другую историю
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      onUploadingChange(false);
    };
  }, [onUploadingChange]);

  const track = value.trim();

  const upload = async (file: File) => {
    setUploadError("");
    if (file.size > MAX_BYTES) {
      setUploadError("stories.musicTooLarge");
      return;
    }
    setUploading(true);
    onUploadingChange(true);
    try {
      const url = await onUpload(file);
      if (open.current) onChange(url);
    } catch (error) {
      if (open.current) setUploadError(uploadErrorKey(error));
    } finally {
      if (open.current) {
        setUploading(false);
        onUploadingChange(false);
      }
    }
  };

  return (
    <div>
      <label htmlFor={`${id}-url`} className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
        {t("stories.music")}
      </label>

      <div className="flex flex-wrap items-center gap-3 mb-2">
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInput.current?.click()}
          className="text-xs font-semibold text-primary border border-primary rounded-xl px-3.5 py-2.5 cursor-pointer hover:bg-primary/5 disabled:opacity-50 disabled:cursor-wait"
        >
          {t(uploading ? "stories.musicUploading" : "stories.musicChoose")}
        </button>
        <span id={`${id}-limits`} className="text-[11px] text-slate-500">{t("stories.musicLimits")}</span>
        <input
          ref={fileInput}
          type="file"
          accept=".mp3,.m4a,audio/mpeg,audio/mp4"
          aria-label={t("stories.musicChoose")}
          aria-describedby={`${id}-limits`}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Тот же файл можно выбрать снова после ошибки
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
      </div>
      {uploadError && <p role="alert" className="text-xs text-red-700 mb-2">{t(uploadError)}</p>}

      <input
        id={`${id}-url`}
        type="url"
        pattern="https://.+"
        title={t("stories.musicHint")}
        aria-describedby={`${id}-hint`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="https://.../track.mp3"
        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
      />
      <p id={`${id}-hint`} className="text-[11px] text-slate-500 mt-1">{t("stories.musicHint")}</p>
      {/^https:\/\/.+/.test(track) && (
        <audio
          controls
          preload="none"
          src={track}
          aria-label={t("stories.musicPreview")}
          onError={() => setFailedUrl(track)}
          className="w-full h-10 mt-2"
        />
      )}
      {failedUrl !== "" && failedUrl === track && (
        <p role="alert" className="text-xs text-red-700 mt-1">{t("stories.musicError")}</p>
      )}
    </div>
  );
}
