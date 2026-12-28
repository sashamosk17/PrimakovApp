import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "../../context/LanguageContext";
import { ALERT, SECONDARY } from "../../components/ui/styles";

/** Совпадает с MAX_DISH_PHOTO_BYTES на сервере: большой файл не отправляем впустую. */
const MAX_BYTES = 5 * 1024 * 1024;

/** Код ответа сервера → ключ перевода. */
const FAILURES: Record<string, string> = {
  PAYLOAD_TOO_LARGE: "canteen.photoTooLarge",
  UNSUPPORTED_IMAGE: "canteen.photoUnsupported",
  UPLOAD_NOT_CONFIGURED: "canteen.photoNotConfigured",
  STORAGE_FULL: "canteen.photoStorageFull",
  RATE_LIMIT_EXCEEDED: "import.rateLimit",
};

/** nginx отвечает 413 без JSON, поэтому статус проверяется отдельно от кода. */
function failureKey(error: unknown): string {
  const response = (error as { response?: { status?: number; data?: { error?: { code?: string } } } }).response;
  if (response?.status === 413) return "canteen.photoTooLarge";
  return FAILURES[response?.data?.error?.code ?? ""] ?? "canteen.photoFailed";
}

interface Props {
  value: string | null;
  onChange: (url: string | null) => void;
  onUpload: (file: File) => Promise<string>;
  /** Пока фото загружается, форму сохранять нельзя: блюдо ушло бы без него. */
  onUploadingChange: (isUploading: boolean) => void;
}

export function PhotoField({ value, onChange, onUpload, onUploadingChange }: Props) {
  const { t } = useLanguage();
  const limitsId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  // Форму могли закрыть до конца загрузки
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => { isOpen.current = false; };
  }, []);

  const upload = async (file: File) => {
    setError(file.size > MAX_BYTES ? "canteen.photoTooLarge" : "");
    if (file.size > MAX_BYTES) return;
    setIsUploading(true);
    onUploadingChange(true);
    try {
      const url = await onUpload(file);
      if (isOpen.current) onChange(url);
    } catch (failure) {
      if (isOpen.current) setError(failureKey(failure));
    } finally {
      if (isOpen.current) {
        setIsUploading(false);
        onUploadingChange(false);
      }
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        {value && <img src={value} alt={t("canteen.photo")} width={96} height={72} className="w-24 h-18 object-cover rounded-xl bg-slate-100" />}
        <button type="button" disabled={isUploading} onClick={() => input.current?.click()} aria-describedby={limitsId} className={SECONDARY}>
          {t(isUploading ? "canteen.photoUploading" : value ? "canteen.photoReplace" : "canteen.photoChoose")}
        </button>
        {value && !isUploading && (
          <button type="button" onClick={() => onChange(null)} className={SECONDARY}>{t("canteen.photoRemove")}</button>
        )}
        <span id={limitsId} className="text-[11px] text-slate-500">{t("canteen.photoLimits")}</span>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label={t("canteen.photoChoose")} hidden
          onChange={event => {
            const file = event.target.files?.[0];
            // Тот же файл можно выбрать снова после ошибки
            event.target.value = "";
            if (file) void upload(file);
          }} />
      </div>
      {error && <p role="alert" className={ALERT}>{t(error)}</p>}
    </div>
  );
}
