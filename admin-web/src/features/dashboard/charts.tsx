import { useState, type ReactNode } from "react";
import { useLanguage } from "../../context/LanguageContext";
import { axisMax } from "./statistics";

export interface Series { name: string; color: string; values: number[] }

// Пара проверена на различимость при дальтонизме; фирменный #8B0000 слишком тёмный для столбцов
export const RED = "bg-red-700";
export const BLUE = "bg-blue-600";
const PLOT_HEIGHT = 180;

export function ChartCard({ title, note, children, table }: { title: string; note: string; children: ReactNode; table: string[][] }) {
  const { t } = useLanguage();
  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
      <h2 className="text-lg font-bold font-display text-on-surface">{title}</h2>
      <p className="text-xs text-slate-600">{note}</p>
      {children}
      <details>
        <summary className="py-3 text-xs font-bold text-primary cursor-pointer">{t("stats.table")}</summary>
        <DataTable rows={table} />
      </details>
    </article>
  );
}

/** Первая строка — заголовки. */
export function DataTable({ rows: [head, ...rows] }: { rows: string[][] }) {
  return (
    <div className="max-h-96 overflow-auto" tabIndex={0} role="group" aria-label={head[0]}>
      <table className="w-full text-left text-sm">
        <thead>
          <tr>{head.map(name => <th key={name} scope="col" className="py-2 pr-4 text-xs text-slate-600">{name}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-slate-100">
              {row.map((cell, column) => <td key={column} className="py-2 pr-4 tabular-nums">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Столбцы с общей осью. Значения — под курсором, стрелками с клавиатуры и в таблице под графиком. */
export function ColumnChart({ label, points, series }: { label: string; points: { key: string; short: string; full: string }[]; series: Series[] }) {
  const { t } = useLanguage();
  const [active, setActive] = useState<number>();
  const max = axisMax(series.flatMap(({ values }) => values));
  const labelEvery = Math.ceil(points.length / 12);
  const move = (step: number) => setActive(now => Math.min(points.length - 1, Math.max(0, now === undefined ? 0 : now + step)));
  const shown = active === undefined ? undefined : points[active];

  return (
    <div>
      {series.length > 1 && (
        <ul className="flex flex-wrap gap-4 text-xs text-slate-600">
          {series.map(({ name, color }) => (
            <li key={name} className="flex items-center gap-1.5"><span className={`w-3 h-3 rounded-sm ${color}`} />{name}</li>
          ))}
        </ul>
      )}
      <p aria-live="polite" className="min-h-5 my-2 text-xs font-semibold text-on-surface">
        {shown ? `${shown.full}: ${series.map(({ name, values }) => `${name.toLowerCase()} ${values[active!]}`).join(", ")}` : t("stats.pointHint")}
      </p>
      <div className="flex">
        <div aria-hidden="true" className="relative w-10 shrink-0 text-[11px] text-slate-600 tabular-nums" style={{ height: PLOT_HEIGHT }}>
          {[0, 1, 2, 3, 4].map(n => (
            <span key={n} className="absolute right-2 translate-y-1/2" style={{ bottom: `${n * 25}%` }}>{(max / 4) * n}</span>
          ))}
        </div>
        <div tabIndex={0} role="group" aria-label={`${label}. ${t("stats.keys")}`} className="min-w-0 flex-1 overflow-x-auto rounded-sm"
          onPointerLeave={() => setActive(undefined)} onBlur={() => setActive(undefined)}
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            move(event.key === "ArrowRight" ? 1 : -1);
          }}>
          <div className="relative flex" style={{ height: PLOT_HEIGHT + 24, minWidth: points.length * 10 }}>
            {[0, 1, 2, 3, 4].map(n => (
              <span key={n} className={`absolute inset-x-0 h-px ${n ? "bg-slate-100" : "bg-slate-300"}`} style={{ bottom: 24 + (PLOT_HEIGHT * n) / 4 }} />
            ))}
            {points.map(({ key, short }, index) => (
              <div key={key} data-point={key} onPointerEnter={() => setActive(index)}
                className={`relative flex-1 min-w-0 flex items-end justify-center gap-0.5 px-px ${index === active ? "bg-slate-100" : ""}`}
                style={{ height: PLOT_HEIGHT }}>
                {series.map(({ name, color, values }) => (
                  <span key={name} className={`flex-1 max-w-6 rounded-t ${color}`} style={{ height: `${(values[index] / max) * 100}%` }} />
                ))}
                {index % labelEvery === 0 && (
                  <span aria-hidden="true" className={`absolute top-full mt-1.5 text-[11px] text-slate-600 whitespace-nowrap ${index === 0 && points.length > 12 ? "left-0" : ""}`}>{short}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BarList({ items }: { items: { name: string; count: number }[] }) {
  const max = Math.max(1, ...items.map(({ count }) => count));
  return (
    <ul className="space-y-4 py-2">
      {items.map(({ name, count }) => (
        <li key={name} className="grid grid-cols-[6rem_1fr] items-center gap-2 text-sm">
          <span className="break-words">{name}</span>
          <span className="flex items-center gap-2">
            <span className={`h-4 rounded-r ${RED}`} style={{ width: `calc((100% - 3rem) * ${count / max})` }} />
            <strong>{count}</strong>
          </span>
        </li>
      ))}
    </ul>
  );
}
