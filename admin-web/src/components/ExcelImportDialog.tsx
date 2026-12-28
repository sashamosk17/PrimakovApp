import { useId, useState } from "react";
import { getFriendlyErrorMessage } from "../api/client";
import { useLanguage } from "../context/LanguageContext";
import { Dialog } from "./ui/Dialog";
import { Icon } from "./ui/Icon";

/** Совпадает с MAX_IMPORT_FILE_BYTES на сервере: большой файл не отправляем впустую. */
const MAX_BYTES = 1024 * 1024;

export interface ImportRow {
  row: number;
  title: string;
  status: "new" | "duplicate" | "error";
  errors: { column: string; code: string }[];
  /** Код пояснения к новой строке: что ещё произойдёт при подтверждении. */
  note?: string;
}

export interface ImportPreview {
  rows: ImportRow[];
  summary: Record<ImportRow["status"], number>;
}

export interface ImportResult {
  created: number;
  skipped: number;
}

export interface ImportApi {
  template: () => Promise<Blob>;
  preview: (file: File) => Promise<ImportPreview>;
  confirm: (file: File) => Promise<ImportResult>;
}

/** Код ответа сервера → ключ перевода. */
const FAILURES: Record<string, string> = {
  IMPORT_INVALID_FILE: "import.invalidFile",
  IMPORT_MISSING_COLUMNS: "import.missingColumns",
  IMPORT_EMPTY: "import.empty",
  IMPORT_TOO_MANY_ROWS: "import.tooManyRows",
  IMPORT_HAS_ERRORS: "import.fixErrors",
  PAYLOAD_TOO_LARGE: "import.tooLarge",
  RATE_LIMIT_EXCEEDED: "import.rateLimit",
};

/** nginx отвечает 413 без JSON, поэтому статус проверяется отдельно от кода. */
function failureKey(error: unknown): string | undefined {
  const response = (error as { response?: { status?: number; data?: { error?: { code?: string } } } }).response;
  if (response?.status === 413) return "import.tooLarge";
  return FAILURES[response?.data?.error?.code ?? ""];
}

const BUTTON = "px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default";
const SECONDARY = `${BUTTON} bg-slate-100 text-slate-700 hover:bg-slate-200`;
const PRIMARY = `${BUTTON} bg-primary text-white hover:bg-primary-container`;

interface Props {
  title: string;
  templateName: string;
  api: ImportApi;
  /** Текст итога после подтверждения. */
  describeResult: (result: ImportResult) => string;
  onImported: () => void;
  onClose: () => void;
}

/** Общий импорт из Excel: шаблон → файл → предпросмотр с ошибками по строкам → подтверждение. */
export function ExcelImportDialog({ title, templateName, api, describeResult, onImported, onClose }: Props) {
  const { t } = useLanguage();
  const titleId = useId();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<ImportPreview>();
  const [result, setResult] = useState<ImportResult>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  /** `partial` — сбой мог случиться после записи части строк. */
  const run = async (work: () => Promise<void>, partial = false) => {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (failure) {
      const key = failureKey(failure);
      const message = key ? t(key) : getFriendlyErrorMessage(failure);
      setError(partial && !key ? `${message} ${t("import.partial")}` : message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setFile(undefined);
    setPreview(undefined);
    setError("");
  };

  const choose = (chosen: File) => {
    if (chosen.size > MAX_BYTES) {
      setError(t("import.tooLarge"));
      return;
    }
    void run(async () => {
      setPreview(await api.preview(chosen));
      setFile(chosen);
    });
  };

  const download = () => run(async () => {
    const url = URL.createObjectURL(await api.template());
    const link = document.createElement("a");
    link.href = url;
    link.download = templateName;
    link.click();
    URL.revokeObjectURL(url);
  });

  const confirm = () => run(async () => {
    try {
      setResult(await api.confirm(file!));
    } finally {
      // И после сбоя: часть строк могла добавиться, список должен это показать
      onImported();
    }
  }, true);

  return (
    <Dialog titleId={titleId} onDismiss={() => { if (!busy) onClose(); }}>
      <div className="glass-modal rounded-3xl p-4 sm:p-7 w-[32rem] max-w-full space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3 id={titleId} className="font-bold text-lg text-slate-800">{title}</h3>
          <button type="button" aria-label={t("modals.close")} onClick={onClose} disabled={busy}
            className="p-2 text-slate-600 rounded-xl hover:bg-slate-100 cursor-pointer">
            <Icon name="close" />
          </button>
        </div>

        {error && <p role="alert" className="p-3 rounded-xl bg-red-50 text-red-800 text-xs">{error}</p>}
        {busy && <p role="status" className="text-xs text-slate-600">{t("import.working")}</p>}

        {result ? (
          <>
            <p role="status" className="text-sm font-semibold text-green-800">{describeResult(result)}</p>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className={PRIMARY}>{t("import.done")}</button>
            </div>
          </>
        ) : preview && file ? (
          <ImportPreviewList file={file} preview={preview} busy={busy} onReset={reset} onConfirm={confirm} />
        ) : (
          <>
            <p className="text-xs text-slate-600">{t("import.intro")}</p>
            <button type="button" onClick={download} disabled={busy} className={SECONDARY}>{t("import.template")}</button>
            <label className="block text-center p-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 cursor-pointer focus-within:ring-2 focus-within:ring-primary">
              <span className="block text-sm font-semibold text-primary">{t("import.choose")}</span>
              <span className="block text-xs text-slate-500 mt-1">{t("import.limits")}</span>
              <input type="file" accept=".xlsx" className="sr-only" disabled={busy}
                onChange={event => {
                  const chosen = event.target.files?.[0];
                  // Тот же файл после исправления должен выбираться снова
                  event.target.value = "";
                  if (chosen) choose(chosen);
                }} />
            </label>
          </>
        )}
      </div>
    </Dialog>
  );
}

interface PreviewProps {
  file: File;
  preview: ImportPreview;
  busy: boolean;
  onReset: () => void;
  onConfirm: () => void;
}

function ImportPreviewList({ file, preview, busy, onReset, onConfirm }: PreviewProps) {
  const { t } = useLanguage();
  const { rows, summary } = preview;
  const note = (row: ImportRow) => {
    if (row.status === "new") return row.note ? t(`import.note.${row.note}`) : t("import.willAdd");
    if (row.status === "duplicate") return t("import.duplicate");
    return row.errors.map(error => `${error.column}: ${t(`import.error.${error.code}`)}`).join(". ");
  };

  return (
    <>
      <p className="text-xs text-slate-500 break-all">{file.name}</p>
      <div className="flex flex-wrap gap-2 text-xs font-semibold">
        <span className="px-3 py-1 rounded-full bg-green-100 text-green-800">{t("import.countNew")}: {summary.new}</span>
        <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-600">{t("import.countDuplicate")}: {summary.duplicate}</span>
        <span className="px-3 py-1 rounded-full bg-red-100 text-red-800">{t("import.countError")}: {summary.error}</span>
      </div>
      <ul tabIndex={0} aria-label={t("import.rows")} className="max-h-[40dvh] overflow-y-auto space-y-2">
        {rows.map(row => (
          <li key={row.row} className={`p-3 rounded-xl text-xs ${row.status === "error" ? "bg-red-50" : "bg-slate-50"}`}>
            <span className="block font-semibold text-slate-800 break-words">
              {t("import.row")} {row.row}{row.title && ` · ${row.title}`}
            </span>
            <span className={row.status === "error" ? "text-red-800" : row.status === "new" ? "text-green-800" : "text-slate-500"}>
              {note(row)}
            </span>
          </li>
        ))}
      </ul>
      {summary.error > 0 && <p className="text-xs text-red-800">{t("import.fixErrors")}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onReset} disabled={busy} className={SECONDARY}>{t("import.otherFile")}</button>
        <button type="button" onClick={onConfirm} disabled={busy || summary.error > 0 || summary.new === 0} className={PRIMARY}>
          {t("import.add")} {summary.new}
        </button>
      </div>
    </>
  );
}
