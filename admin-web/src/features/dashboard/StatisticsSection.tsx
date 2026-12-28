import { useEffect, useState } from "react";
import { getFriendlyErrorMessage } from "../../api/client";
import { ALERT, INPUT, SECONDARY } from "../../components/ui/styles";
import { useLanguage } from "../../context/LanguageContext";
import type { SchoolStatistics } from "../../types";
import { schoolToday } from "../announcements/audience";
import { BarList, BLUE, ChartCard, ColumnChart, DataTable, RED } from "./charts";
import { defaultFilter, filterError, fullDay, shortDay, type StatisticsFilter } from "./statistics";
import { downloadStatistics, getStatistics } from "./statisticsApi";

/** Дашборд администратора: ключевые числа и графики по выбранным периоду, классу и предмету (BE-297, BE-298). */
export function StatisticsSection() {
  const { t, language } = useLanguage();
  const [filter, setFilter] = useState(() => defaultFilter(schoolToday()));
  const [data, setData] = useState<SchoolStatistics>();
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState<"xlsx" | "pdf">();
  const invalid = filterError(filter);

  useEffect(() => {
    if (invalid) return;
    let isCurrent = true;
    setLoading(true);
    setError("");
    getStatistics(filter)
      .then(result => { if (isCurrent) setData(result); })
      .catch(failure => {
        if (!isCurrent) return;
        // Прежние цифры под новым фильтром были бы неправдой
        setData(undefined);
        setError(getFriendlyErrorMessage(failure));
      })
      .finally(() => { if (isCurrent) setLoading(false); });
    return () => { isCurrent = false; };
  }, [filter, invalid, attempt]);

  const change = (part: Partial<StatisticsFilter>) => setFilter(now => ({ ...now, ...part }));
  const download = async (format: "xlsx" | "pdf") => {
    setDownloading(format);
    setError("");
    try {
      await downloadStatistics(filter, format, language);
    } catch (failure) {
      setError(getFriendlyErrorMessage(failure));
    } finally {
      setDownloading(undefined);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-on-surface">{t("nav.dashboard")}</h1>
        <div className="flex flex-wrap gap-2">
          {(["xlsx", "pdf"] as const).map(format => (
            <button key={format} type="button" className={SECONDARY} disabled={Boolean(invalid || downloading)} onClick={() => void download(format)}>
              {t(downloading === format ? "stats.downloading" : `stats.download.${format}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(["from", "to"] as const).map(name => (
          <label key={name} className="text-xs text-slate-600 space-y-1">
            <span>{t(`stats.${name}`)}</span>
            <input type="date" className={INPUT} value={filter[name]} aria-invalid={Boolean(invalid)} onChange={event => change({ [name]: event.target.value })} />
          </label>
        ))}
        {(["groupId", "subject"] as const).map(name => (
          <label key={name} className="text-xs text-slate-600 space-y-1">
            <span>{t(`stats.${name}`)}</span>
            <select className={INPUT} value={filter[name]} onChange={event => change({ [name]: event.target.value })}>
              <option value="">{t(`stats.${name}.all`)}</option>
              {(name === "groupId" ? data?.options.groups : data?.options.subjects)?.map(value => <option key={value}>{value}</option>)}
              {filter[name] && !data && <option>{filter[name]}</option>}
            </select>
          </label>
        ))}
      </div>
      {filter.subject && <p className="text-xs text-slate-600">{t("stats.subjectHint")}</p>}
      {invalid && <p role="alert" className={ALERT}>{t(invalid)}</p>}
      {error && (
        <div role="alert" className={`${ALERT} flex flex-wrap items-center justify-between gap-2`}>
          {error}
          <button type="button" className={SECONDARY} onClick={() => setAttempt(n => n + 1)}>{t("stats.retry")}</button>
        </div>
      )}
      {!data && isLoading && <p role="status" className="py-12 text-center text-sm text-slate-600">{t("stats.loading")}</p>}
      {data && !invalid && (
        <div aria-busy={isLoading} className={`space-y-4 transition-opacity ${isLoading ? "opacity-50" : ""}`}>
          <Content data={data} />
        </div>
      )}
    </div>
  );
}

function Content({ data: { requests, students, teachers } }: { data: SchoolStatistics }) {
  const { t, language } = useLanguage();
  const number = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 1 });
  const since = students.collectedSince;
  const tiles = [
    ["open", t("stats.open"), number(requests.open), t("stats.openNote")],
    ["overdue", t("stats.overdue"), number(requests.overdue), t("stats.overdueNote")],
    ["averageHours", t("stats.average"), requests.averageHours === null ? t("stats.noData") : `${number(requests.averageHours)} ${t("stats.hours")}`,
      `${t("stats.averageNote")}: ${number(requests.completed)}`],
    ["activeStudents", t("stats.active"), since ? `${number(students.active)} ${t("stats.of")} ${number(students.total)}` : t("stats.noData"), t("stats.activeNote")],
  ];
  const typeName = (type: string) => {
    const name = t(`stats.type.${type}`);
    return name.startsWith("stats.") ? type : name;
  };
  const types = requests.byType.map(({ type, count }) => ({ name: typeName(type), count }));
  const weeks = requests.byWeek;
  return (
    <>
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([key, label, value, note]) => (
          <div key={key} className="rounded-2xl border border-slate-200 bg-white p-5">
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd data-stat={key} className="my-1 text-3xl font-extrabold font-display text-on-surface">{value}</dd>
            <dd className="text-xs text-slate-600">{note}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title={t("stats.weeks")} note={t("stats.weeksNote")}
          table={[[t("stats.week"), t("stats.created"), t("stats.completed")], ...weeks.map(w => [fullDay(w.weekStart), String(w.created), String(w.completed)])]}>
          <ColumnChart label={t("stats.weeks")} points={weeks.map(w => ({ key: w.weekStart, short: shortDay(w.weekStart), full: `${t("stats.week")} ${fullDay(w.weekStart)}` }))}
            series={[{ name: t("stats.created"), color: RED, values: weeks.map(w => w.created) }, { name: t("stats.completed"), color: BLUE, values: weeks.map(w => w.completed) }]} />
        </ChartCard>
        <ChartCard title={t("stats.types")} note={t("stats.typesNote")}
          table={[[t("stats.type"), t("stats.count")], ...types.map(({ name, count }) => [name, String(count)])]}>
          {types.length ? <BarList items={types} /> : <p className="py-6 text-sm text-slate-600">{t("stats.noRequests")}</p>}
        </ChartCard>
      </div>
      <ChartCard title={t("stats.days")} note={since ? `${t("stats.daysNote")} ${fullDay(since)}` : t("stats.daysEmpty")}
        table={[[t("stats.day"), t("stats.visitors")], ...students.byDay.map(({ day, count }) => [fullDay(day), String(count)])]}>
        {students.byDay.length > 0
          ? <ColumnChart label={t("stats.days")} points={students.byDay.map(({ day }) => ({ key: day, short: shortDay(day), full: fullDay(day) }))}
              series={[{ name: t("stats.visitors"), color: RED, values: students.byDay.map(({ count }) => count) }]} />
          : <p className="py-6 text-sm text-slate-600">{t("stats.noData")}</p>}
      </ChartCard>
      <article className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="text-lg font-bold font-display text-on-surface">{t("stats.teachers")}</h2>
        <p className="text-xs text-slate-600">{t("stats.teachersNote")}</p>
        {teachers.length === 0 ? <p className="py-6 text-sm text-slate-600">{t("stats.noTeachers")}</p> : (
          <DataTable rows={[
            [t("stats.teacher"), t("stats.activeDays"), t("stats.lessons"), t("stats.homework")],
            ...teachers.map(row => [row.teacherName, since ? String(row.activeDays) : t("stats.noData"), String(row.lessons), String(row.withHomework)]),
          ]} />
        )}
      </article>
      <p className="p-4 rounded-xl bg-amber-50 text-amber-900 text-sm">{t("stats.noAttendance")}</p>
    </>
  );
}
