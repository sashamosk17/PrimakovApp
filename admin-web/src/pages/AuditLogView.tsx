import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../api/client";
import { downloadXlsx } from "../api/downloadXlsx";
import { logFailure } from "../app/logFailure";
import { Icon } from "../components/ui/Icon";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { MOCK_AUDIT_LOGS } from "../data/mockData";
import type { AuditLogEntry } from "../types";

const URL_PATH = "/admin/audit-logs";
const PAGE_SIZE = 100;
const SECTIONS = [
  ["", "audit.filterAll"],
  ["USER", "audit.filterUsers"],
  ["SCHEDULE", "audit.filterSchedule"],
  ["REQUEST", "audit.filterRequests"],
  ["BOARDING", "audit.filterBoarding"],
  ["GRADE", "audit.filterGrades"],
  ["CANTEEN", "audit.filterCanteen"],
] as const;

interface FilterOptions {
  actors: { id: string; name: string }[];
  actions: { code: string; label: string }[];
}

interface Loaded {
  /** Запрос, на который получен ответ: пока он не совпадает с текущим, идёт загрузка. */
  request: string;
  logs: AuditLogEntry[];
  total: number;
  failed: boolean;
  /** Сколько записей сервера уже пройдено: повторы в список не попадают, но смещение двигают. */
  offset: number;
}

export function AuditLogView({ isDemoMode }: { isDemoMode: boolean }) {
  const { t, language } = useLanguage();
  const { showToast } = useToast();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [userId, setUserId] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [search, setSearch] = useState("");
  const [reload, setReload] = useState(0);
  const [options, setOptions] = useState<FilterOptions>({ actors: [], actions: [] });
  const [loaded, setLoaded] = useState<Loaded>({ request: "", logs: [], total: 0, failed: false, offset: 0 });
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Пустой фильтр не отправляется
  const filters = {
    from: from || undefined,
    to: to || undefined,
    userId: userId || undefined,
    action: action || undefined,
    entity: entity || undefined,
    lang: language,
  };
  const request = JSON.stringify([filters, reload]);
  const periodInvalid = Boolean(from && to && from > to);
  const isLoading = !isDemoMode && !periodInvalid && loaded.request !== request;

  const fetchPage = useCallback(async (query: string, offset: number) => {
    const [params] = JSON.parse(query);
    const { data } = await apiClient.get(URL_PATH, {
      params: { ...params, limit: PAGE_SIZE, offset },
      silent: true,
    });
    return data.data as { logs: AuditLogEntry[]; total: number };
  }, []);

  useEffect(() => {
    if (isDemoMode || periodInvalid) return;
    let cancelled = false;
    fetchPage(request, 0)
      .then((page) => {
        if (!cancelled) setLoaded({ request, ...page, failed: false, offset: page.logs.length });
      })
      .catch((error: unknown) => {
        logFailure("audit logs", error);
        if (!cancelled) setLoaded({ request, logs: [], total: 0, failed: true, offset: 0 });
      });
    return () => {
      cancelled = true;
    };
  }, [request, isDemoMode, periodInvalid, fetchPage]);

  useEffect(() => {
    if (isDemoMode) return;
    let cancelled = false;
    apiClient
      .get(`${URL_PATH}/filters`, { params: { lang: language }, silent: true })
      .then(({ data }) => {
        if (!cancelled) setOptions(data.data);
      })
      // Журнал виден и без списков фильтров
      .catch((error: unknown) => logFailure("audit filters", error));
    return () => {
      cancelled = true;
    };
  }, [language, reload, isDemoMode]);

  const loadMore = async () => {
    try {
      setIsLoadingMore(true);
      const page = await fetchPage(loaded.request, loaded.offset);
      setLoaded((current) => {
        if (current.request !== loaded.request) return current;
        // Новые записи сдвигают страницы: уже показанные не повторяются
        const known = new Set(current.logs.map((log) => log.id));
        const added = page.logs.filter((log) => !known.has(log.id));
        return { ...current, logs: [...current.logs, ...added], total: page.total, offset: current.offset + page.logs.length };
      });
    } catch (error) {
      logFailure("audit logs page", error);
      showToast(t("audit.error"), "error");
    } finally {
      setIsLoadingMore(false);
    }
  };

  const exportFile = async () => {
    setIsExporting(true);
    const result = await downloadXlsx(`${URL_PATH}/export`, filters, "activity-log.xlsx");
    if (!result.ok) {
      logFailure("audit export", result.error);
      showToast(t(result.tooLarge ? "audit.exportTooLarge" : "audit.exportError"), "error");
    }
    setIsExporting(false);
  };

  const logs = isDemoMode ? MOCK_AUDIT_LOGS : loaded.logs;
  const total = isDemoMode ? MOCK_AUDIT_LOGS.length : loaded.total;
  const needle = search.trim().toLowerCase();
  const visible = needle
    ? logs.filter((log) =>
        [log.userName, log.userEmail, log.actionText, log.objectText, log.changesText]
          .join(" ")
          .toLowerCase()
          .includes(needle)
      )
    : logs;

  const formatTime = (value: string) =>
    new Date(value).toLocaleString(language === "en" ? "en-GB" : "ru-RU", {
      timeZone: "Europe/Moscow",
      dateStyle: "short",
      timeStyle: "short",
    });

  const field =
    "block mt-1 w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 rounded-xl font-medium text-slate-700 dark:text-slate-200";
  const caption = "text-[10px] font-bold text-slate-400 uppercase tracking-wider";
  const button =
    "flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-2xl cursor-pointer disabled:opacity-50 disabled:cursor-default";
  const secondary = `${button} bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200`;
  const message = (text: string) => <div className="p-12 text-center text-xs text-slate-400">{text}</div>;

  const body = () => {
    if (periodInvalid) return message(t("audit.periodInvalid"));
    if (isLoading) return message(t("audit.loading"));
    if (loaded.failed) {
      return (
        <div className="p-12 text-center text-xs text-slate-500 space-y-3">
          <p>{t("audit.error")}</p>
          <button type="button" onClick={() => setReload((n) => n + 1)} className="font-bold text-primary cursor-pointer">
            {t("audit.retry")}
          </button>
        </div>
      );
    }
    if (visible.length === 0) return message(t("audit.empty"));
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-[10px] uppercase font-bold text-slate-400 bg-slate-50/80 dark:bg-slate-800/80 tracking-wider border-b border-slate-200/60 dark:border-slate-700/60">
            <tr>
              <th className="py-3 px-4">{t("audit.colTime")}</th>
              <th className="py-3 px-4">{t("audit.colUser")}</th>
              <th className="py-3 px-4">{t("audit.colAction")}</th>
              <th className="py-3 px-4">{t("audit.colEntity")}</th>
              <th className="py-3 px-4">{t("audit.colDetails")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700/40">
            {visible.map((log) => (
              <tr key={log.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-700/30">
                <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">{formatTime(log.createdAt)}</td>
                <td className="py-3.5 px-4">
                  <p className="font-bold text-slate-900 dark:text-slate-100">
                    {log.userName || log.userEmail || t("audit.system")}
                  </p>
                  {log.userName && <p className="text-[10px] text-slate-400">{log.userEmail}</p>}
                </td>
                <td
                  className={`py-3.5 px-4 font-semibold ${
                    log.action.startsWith("FAILED_") ? "text-red-700 dark:text-red-300" : "text-slate-800 dark:text-slate-200"
                  }`}
                >
                  {log.actionText}
                </td>
                <td className="py-3.5 px-4 min-w-56 text-slate-700 dark:text-slate-300">{log.objectText}</td>
                <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">{log.changesText || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-12">
      <section className="bg-white/60 dark:bg-slate-900/60 p-6 rounded-3xl border border-slate-200/60 dark:border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-2xl font-extrabold text-on-surface dark:text-white font-headline tracking-tight">
            {t("audit.title")}
          </h3>
          <p className="text-secondary dark:text-slate-400 text-xs font-medium mt-1">{t("audit.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setReload((n) => n + 1)} disabled={isLoading} className={secondary}>
            <Icon className={`text-base ${isLoading ? "animate-spin" : ""}`} name="refresh" />
            {t("audit.refresh")}
          </button>
          <button
            type="button"
            onClick={() => void exportFile()}
            disabled={isDemoMode || isExporting || periodInvalid}
            className={`${button} bg-red-900 text-white`}
          >
            {t(isExporting ? "audit.exporting" : "audit.export")}
          </button>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className={caption}>
          {t("audit.from")}
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
        </label>
        <label className={caption}>
          {t("audit.to")}
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} />
        </label>
        <label className={caption}>
          {t("audit.userFilter")}
          <select value={userId} onChange={(e) => setUserId(e.target.value)} className={field}>
            <option value="">{t("audit.allUsers")}</option>
            {options.actors.map((actor) => (
              <option key={actor.id} value={actor.id}>{actor.name}</option>
            ))}
          </select>
        </label>
        <label className={caption}>
          {t("audit.actionFilter")}
          <select value={action} onChange={(e) => setAction(e.target.value)} className={field}>
            <option value="">{t("audit.allActions")}</option>
            {options.actions.map((item) => (
              <option key={item.code} value={item.code}>{item.label}</option>
            ))}
          </select>
        </label>
        <label className={caption}>
          {t("audit.search")}
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} className={field} />
        </label>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SECTIONS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={entity === id}
            onClick={() => setEntity(id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              entity === id
                ? "bg-red-900 text-white"
                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700"
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800/90 rounded-3xl border border-slate-200/60 dark:border-slate-700/60 overflow-hidden">
        {body()}
        {!isLoading && !periodInvalid && logs.length > 0 && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-slate-200/60 dark:border-slate-700">
            <span className="text-[11px] text-slate-500">
              {t("audit.shown")}: {logs.length} / {total}
            </span>
            {logs.length < total && (
              <button type="button" onClick={() => void loadMore()} disabled={isLoadingMore} className={secondary}>
                {t("audit.more")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
