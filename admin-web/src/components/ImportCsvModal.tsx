import React, { useState } from "react";
import { useLanguage } from "../context/LanguageContext";

interface ImportCsvModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (users: any[]) => Promise<void>;
}

export const ImportCsvModal: React.FC<ImportCsvModalProps> = ({
  isOpen,
  onClose,
  onImport,
}) => {
  const { t, language } = useLanguage();
  const [csvText, setCsvText] = useState(
    `email,firstName,lastName,role\nandrey.orlov@primakov.school,Андрей,Орлов,STUDENT\nalena.vasileva@primakov.school,Алена,Васильева,STUDENT`
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const lines = csvText.trim().split("\n");
      if (lines.length < 2) {
        throw new Error(language === "en" ? "CSV must contain a header and at least one user record" : "CSV должен содержать заголовок и хотя бы одну строку");
      }

      // Колонки ищутся по заголовку; колонка password из старых шаблонов игнорируется —
      // временные пароли генерирует сервер (ACC-01)
      const cells = (line: string) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const header = cells(lines[0]).map((h) => h.toLowerCase());
      const col = (name: string) => header.indexOf(name.toLowerCase());
      const [emailCol, firstNameCol, lastNameCol, middleNameCol, roleCol] = ["email", "firstName", "lastName", "middleName", "role"].map(col);
      if (emailCol < 0 || firstNameCol < 0 || lastNameCol < 0) {
        throw new Error(language === "en" ? "Header must contain email, firstName, lastName" : "Заголовок должен содержать email, firstName, lastName");
      }

      const users = lines.slice(1)
        .map((line) => line.trim())
        .filter(Boolean)
        .map(cells)
        .filter((row) => row[emailCol] && row[firstNameCol] && row[lastNameCol])
        .map((row) => ({
          email: row[emailCol],
          firstName: row[firstNameCol],
          lastName: row[lastNameCol],
          // Колонка необязательна: старые файлы без неё читаются как раньше
          ...(row[middleNameCol] && { middleName: row[middleNameCol] }),
          role: roleCol >= 0 && row[roleCol] ? row[roleCol].toUpperCase() : "STUDENT",
        }));
      if (users.length === 0) {
        throw new Error(language === "en" ? "No valid rows found" : "Не найдено ни одной корректной строки");
      }

      await onImport(users);
      onClose();
    } catch (err: any) {
      setError(err?.message || (language === "en" ? "CSV Parsing Error" : "Ошибка парсинга CSV"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl p-4 sm:p-7 max-w-lg w-full max-h-[92dvh] overflow-y-auto shadow-2xl border border-slate-100 animate-in fade-in duration-200">
        <div className="flex justify-between items-center mb-4">
          <h4 className="text-lg font-bold font-headline text-on-surface">
            {t("modals.importCsv")}
          </h4>
          <button aria-label={t("modals.close")} onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
            ✕
          </button>
        </div>

        <p className="text-xs text-secondary mb-4 leading-relaxed">
          {language === "en" ? "Paste rows in CSV format:" : "Вставьте строки в формате:"} <code className="bg-slate-100 px-1 py-0.5 rounded text-primary">email,firstName,lastName,middleName,role</code>
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 text-red-700 text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleImportSubmit} className="space-y-4">
          <textarea
            aria-label={t("modals.importCsv")}
            rows={7}
            required
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-1 focus:ring-primary"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              {t("modals.cancel")}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary-container disabled:opacity-50 transition-all cursor-pointer"
            >
              {loading ? (language === "en" ? "Importing..." : "Импорт...") : (language === "en" ? "Start Import" : "Запустить импорт")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

