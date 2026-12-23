import { schoolDate } from "../api/snapshot";
import { Dialog } from "./ui/Dialog";
import { Icon } from "./ui/Icon";
import { useState } from "react";
import { useLanguage } from "../context/LanguageContext";

/** Временный пароль, выданный сервером (ACC-01). Показывается один раз — повторно получить нельзя, только сбросить. */
export type IssuedCredential = {
  email: string;
  temporaryPassword: string;
  temporaryPasswordExpiresAt: string;
};

export type ImportFailure = { email: string; error: string };

type Props = {
  credentials: IssuedCredential[];
  failures?: ImportFailure[];
  onClose: () => void;
};

// Ячейка, начинающаяся с = + - @ или табуляции, в Excel исполняется как формула — экранируем апострофом
const csvCell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
};

function downloadCsv(credentials: IssuedCredential[]) {
  const header = "email,temporaryPassword,expiresAt";
  const rows = credentials.map((c) =>
    [c.email, c.temporaryPassword, c.temporaryPasswordExpiresAt].map(csvCell).join(",")
  );
  // BOM — чтобы Excel открыл кириллицу и спецсимволы корректно
  const blob = new Blob(["﻿" + [header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `primakov_credentials_${schoolDate()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function TemporaryPasswordModal({ credentials, failures = [], onClose }: Props) {
  const { language } = useLanguage();
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const isEn = language === "en";

  const dismiss = () => {
    if (!credentials.length || confirm(isEn ? "Close? Passwords cannot be shown again." : "Закрыть окно? Повторно показать пароли нельзя.")) onClose();
  };

  const handleCopy = async (c: IssuedCredential) => {
    try {
      await navigator.clipboard.writeText(c.temporaryPassword);
      setCopiedEmail(c.email);
    } catch {
      setCopiedEmail(null);
    }
  };

  const expiresLabel = (iso: string) =>
    new Date(iso).toLocaleString(isEn ? "en-GB" : "ru-RU", { dateStyle: "medium", timeStyle: "short" });

  return (
    <Dialog titleId="temp-password-title" onDismiss={dismiss}>
      <div
        className="glass-modal dark:bg-slate-900/90 rounded-3xl p-4 sm:p-7 max-w-lg w-full shadow-2xl animate-modal-pop flex flex-col gap-4 max-h-[85vh]"
      >
        <div className="flex items-start gap-3">
          <Icon className="text-amber-600 bg-amber-50 rounded-2xl p-2" name="key" />
          <div>
            <h4 id="temp-password-title" className="text-lg font-bold font-headline text-on-surface">
              {isEn ? "Temporary passwords issued" : "Выданы временные пароли"}
            </h4>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              {isEn
                ? "Shown only once. Pass them to users securely — at first sign-in they must set their own password."
                : "Показываются только один раз. Передайте их пользователям лично — при первом входе нужно задать свой пароль."}
            </p>
          </div>
        </div>

        {credentials.length > 0 && (
          <ul className="overflow-y-auto min-h-32 divide-y divide-slate-100 border border-slate-100 rounded-2xl">
            {credentials.map((c) => (
              <li key={c.email} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-700 truncate">{c.email}</p>
                  <p className="text-[10px] text-slate-400">
                    {isEn ? "valid until" : "действует до"} {expiresLabel(c.temporaryPasswordExpiresAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <code className="font-mono text-sm font-bold tracking-wide bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 select-all">
                    {c.temporaryPassword}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(c)}
                    aria-label={isEn ? `Copy password for ${c.email}` : `Скопировать пароль ${c.email}`}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-primary hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                  >
                    <Icon className="text-base" name={copiedEmail === c.email ? "check" : "content_copy"} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {failures.length > 0 && (
          <div className="bg-rose-50 border border-rose-100 rounded-2xl p-3 text-xs text-rose-700">
            <p className="font-bold mb-1">
              {isEn ? `Not created: ${failures.length}` : `Не создано: ${failures.length}`}
            </p>
            <ul className="space-y-0.5 max-h-28 overflow-y-auto">
              {failures.map((f) => (
                <li key={f.email}>
                  {f.email} — {f.error}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          {credentials.length > 0 && (
            <button
              type="button"
              onClick={() => downloadCsv(credentials)}
              className="px-4 py-2 text-xs font-bold text-primary border border-primary/30 hover:bg-primary/5 rounded-xl cursor-pointer flex items-center gap-1.5"
            >
              <Icon className="text-sm" name="download" />
              {isEn ? "Download CSV" : "Скачать CSV"}
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            className="px-4 py-2 text-xs font-bold text-white bg-primary hover:opacity-90 rounded-xl cursor-pointer"
          >
            {isEn ? "Done" : "Готово"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
