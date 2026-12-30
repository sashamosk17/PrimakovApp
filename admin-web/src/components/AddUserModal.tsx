import { BoardingCheckbox } from "./BoardingCheckbox";
import { Dialog } from "./ui/Dialog";
import { Field } from "./ui/Field";
import { Icon } from "./ui/Icon";
import React, { useState } from "react";
import type { Role } from "../types";
import { useLanguage } from "../context/LanguageContext";

interface AddUserModalProps {
  onClose: () => void;
  onSubmit: (data: {
    firstName: string;
    lastName: string;
    middleName?: string;
    email: string;
    role: Role;
    isBoarding?: boolean;
  }) => Promise<void>;
}

export const AddUserModal: React.FC<AddUserModalProps> = ({
  onClose,
  onSubmit,
}) => {
  const { t, language } = useLanguage();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("STUDENT");
  const [isBoarding, setIsBoarding] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onSubmit({ firstName, lastName, ...(middleName.trim() && { middleName: middleName.trim() }), email, role, ...(role === "STUDENT" && { isBoarding }) });
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || err?.message || (language === "en" ? "Creation error" : "Ошибка создания"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog titleId="add-user-title" onDismiss={() => { if (!loading) onClose(); }}>
      <div className="glass-modal dark:bg-slate-900/90 rounded-3xl p-4 sm:p-7 max-w-md w-full shadow-2xl animate-modal-pop">
        <div className="flex justify-between items-center mb-5">
          <h4 id="add-user-title" className="text-lg font-bold font-headline text-on-surface">
            {t("modals.addUser")}
          </h4>
          <button
            aria-label={t("modals.cancel")}
            disabled={loading} onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 text-red-700 text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={t("modals.firstName")}>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder={language === "en" ? "John" : "Иван"}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </Field>
            <Field label={t("modals.lastName")}>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder={language === "en" ? "Doe" : "Петров"}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </Field>
          </div>

          <Field label={t("modals.middleName")}>
            <input
              type="text"
              maxLength={100}
              value={middleName}
              onChange={(e) => setMiddleName(e.target.value)}
              placeholder={language === "en" ? "James" : "Андреевич"}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </Field>

          <Field label={t("modals.email")}>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@primakov.school"
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </Field>

          <Field label={t("modals.role")}>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              <option value="STUDENT">{language === "en" ? "Student" : "Ученик (STUDENT)"}</option>
              <option value="TEACHER">{language === "en" ? "Teacher" : "Учитель (TEACHER)"}</option>
              <option value="STAFF">{language === "en" ? "Staff" : "Сотрудник (STAFF)"}</option>
              <option value="ADMIN">{language === "en" ? "Administrator" : "Администратор (ADMIN)"}</option>
            </select>
          </Field>

          {role === "STUDENT" && <BoardingCheckbox checked={isBoarding} onChange={setIsBoarding} />}

          <p className="flex items-start gap-2 text-[11px] text-slate-500 bg-amber-50/70 border border-amber-100 rounded-xl p-2.5">
            <Icon className="text-sm text-amber-600" name="key" />
            {language === "en"
              ? "A temporary password is generated by the server and shown once. The user must change it at first sign-in."
              : "Временный пароль сгенерирует сервер и покажет один раз. При первом входе пользователь задаст свой пароль."}
          </p>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              disabled={loading} onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              {t("modals.cancel")}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary-container disabled:opacity-50 transition-all cursor-pointer"
            >
              {loading
                ? (language === "en" ? "Creating..." : "Создание...")
                : (language === "en" ? "Create Account" : "Создать аккаунт")}
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
