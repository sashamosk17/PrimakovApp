import { useEffect, useState } from "react";
import { apiClient } from "../../api/client";
import { logFailure } from "../../app/logFailure";
import type { BoardingDeparture } from "../../types";
import { useToast } from "../../context/ToastContext";
import { useLanguage } from "../../context/LanguageContext";
import { Icon } from "../ui/Icon";

const URL_PATH = "/boarding/admin/departures";

const moscowDay = (daysAgo: number) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(Date.now() - daysAgo * 86_400_000);

interface Props {
  /** Классы пансиона для фильтра. */
  groups: string[];
  isDemoMode: boolean;
  /** Меняется по кнопке «Обновить ведомость». */
  reloadKey: number;
}

interface Loaded {
  /** Запрос, на который получен ответ: пока он не совпадает с текущим, идёт загрузка. */
  request: string;
  items: BoardingDeparture[];
  truncated: boolean;
  failed: boolean;
}

/** Файл ответа приходит как Blob, и текст ошибки тоже. */
async function errorCode(error: unknown): Promise<string | undefined> {
  const data = (error as { response?: { data?: unknown } }).response?.data;
  if (!(data instanceof Blob)) return undefined;
  try {
    return JSON.parse(await data.text()).error?.code;
  } catch {
    return undefined;
  }
}

export function DepartureHistory({ groups, isDemoMode, reloadKey }: Props) {
  const { showToast } = useToast();
  const { t, language } = useLanguage();
  const [from, setFrom] = useState(() => moscowDay(29));
  const [to, setTo] = useState(() => moscowDay(0));
  const [group, setGroup] = useState("");
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>({ request: "", items: [], truncated: false, failed: false });
  const [isExporting, setIsExporting] = useState(false);

  // Пустое поле даты не отправляется: сервер подставит свою границу
  const filters = { from: from || undefined, to: to || undefined, group: group || undefined };
  const request = JSON.stringify([filters, retry, reloadKey]);
  const isLoading = !isDemoMode && loaded.request !== request;

  useEffect(() => {
    if (isDemoMode) return;
    let cancelled = false;
    const [params] = JSON.parse(request);
    apiClient
      .get(URL_PATH, { params, silent: true })
      .then(({ data }) => {
        if (!cancelled) setLoaded({ request, ...data.data, failed: false });
      })
      .catch((error: unknown) => {
        logFailure("departure history", error);
        if (!cancelled) setLoaded({ request, items: [], truncated: false, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [request, isDemoMode]);

  const download = async () => {
    try {
      setIsExporting(true);
      const { data } = await apiClient.get(`${URL_PATH}/export`, {
        params: { ...filters, lang: language },
        responseType: "blob",
        silent: true,
      });
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = "boarding-departures.xlsx";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      logFailure("departure export", error);
      const tooLarge = (await errorCode(error)) === "EXPORT_TOO_LARGE";
      showToast(t(tooLarge ? "boarding.exportTooLarge" : "boarding.exportError"), "error");
    } finally {
      setIsExporting(false);
    }
  };

  const field = "block mt-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-700";
  const caption = "text-[10px] font-bold text-slate-400 uppercase tracking-wider";
  const groupOptions = [...new Set([...groups, group, ...loaded.items.map((i) => i.groupName)])].filter(Boolean).sort();

  const message = (text: string) => <div className="p-12 text-center text-xs text-slate-400">{text}</div>;

  const body = () => {
    if (isLoading) return message(t("boarding.historyLoading"));
    if (loaded.failed) {
      return (
        <div className="p-12 text-center text-xs text-slate-500 space-y-3">
          <p>{t("boarding.historyError")}</p>
          <button type="button" onClick={() => setRetry((n) => n + 1)} className="font-bold text-primary cursor-pointer">
            {t("boarding.retry")}
          </button>
        </div>
      );
    }
    if (loaded.items.length === 0) return message(t("boarding.historyEmpty"));
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-400 uppercase tracking-wider text-[10px] font-bold">
            <tr>
              <th className="py-3 px-4">{t("boarding.colDateTime")}</th>
              <th className="py-3 px-4">{t("boarding.colStudent")}</th>
              <th className="py-3 px-4">{t("boarding.colClass")}</th>
              <th className="py-3 px-4">{t("boarding.colMark")}</th>
              <th className="py-3 px-4">{t("boarding.colMarkedBy")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loaded.items.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                  {new Date(item.markedAt).toLocaleString(language === "en" ? "en-US" : "ru-RU", {
                    timeZone: "Europe/Moscow",
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </td>
                <td className="py-3 px-4 font-bold text-slate-900">{item.studentName}</td>
                <td className="py-3 px-4 text-slate-600 font-medium">{item.groupName}</td>
                <td className="py-3 px-4">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap ${
                      item.departed ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {t(item.departed ? "boarding.departed" : "boarding.stayed")}
                  </span>
                </td>
                <td className="py-3 px-4 text-slate-600">{item.markedByName || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4 bg-surface-container-lowest p-4 rounded-2xl border border-slate-100 shadow-xs">
        <label className={caption}>
          {t("boarding.dateFrom")}
          <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={field} />
        </label>
        <label className={caption}>
          {t("boarding.dateTo")}
          <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={field} />
        </label>
        <label className={caption}>
          {t("boarding.colClass")}
          <select value={group} onChange={(e) => setGroup(e.target.value)} className={`${field} min-w-36`}>
            <option value="">{t("boarding.allClasses")}</option>
            {groupOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={download}
          disabled={isExporting || isDemoMode}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-white font-bold rounded-xl text-xs cursor-pointer disabled:opacity-50"
        >
          <Icon className="text-base" name="download" />
          {t("boarding.export")}
        </button>
      </div>

      <div className="bg-surface-container-lowest rounded-3xl border border-slate-100 shadow-xs overflow-hidden">
        {!isLoading && loaded.truncated && (
          <p className="px-4 py-3 text-[11px] text-amber-700 border-b border-slate-100">{t("boarding.historyTruncated")}</p>
        )}
        {body()}
      </div>
    </div>
  );
}
