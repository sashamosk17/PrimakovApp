import { BoardingCheckbox } from "./BoardingCheckbox";
import { Icon } from "./ui/Icon";
import React, { useId, useState, useEffect } from "react";
import type { User, Role } from "../types";
import { ALL_GYMNASIUM_CLASSES } from "../pages/ScheduleView";
import { useLanguage } from "../context/LanguageContext";

interface EditUserModalProps {
  isOpen: boolean;
  user: User | null;
  onClose: () => void;
  onSubmit: (id: string, updatedData: any) => Promise<void>;
}

export const EditUserModal: React.FC<EditUserModalProps> = ({
  isOpen,
  user,
  onClose,
  onSubmit,
}) => {
  const { t, language } = useLanguage();
  const fieldId = useId();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("STUDENT");
  const [groupName, setGroupName] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [isBoarding, setIsBoarding] = useState(false);
  const [birthDate, setBirthDate] = useState("");
  const [phone, setPhone] = useState("");
  const [telegram, setTelegram] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName || "");
      setLastName(user.lastName || "");
      setMiddleName(user.middleName || "");
      setEmail(user.email || "");
      setRole(user.role || "STUDENT");
      setGroupName(user.groupName || "");
      setIsActive(user.isActive !== false);
      setIsBoarding(user.isBoarding === true);
      setBirthDate(user.birthDate ? user.birthDate.split("T")[0] : "");
      setPhone(user.phone || "");
      setTelegram(user.telegram || "");
      setError(null);
    }
  }, [user]);

  if (!isOpen || !user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName || !lastName || !email) {
      setError(language === "en" ? "First name, last name and email are required" : "Имя, фамилия и email обязательны для заполнения");
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const payload: any = {
        firstName,
        lastName,
        middleName: middleName.trim() || null,
        email,
        role,
        groupName: role === "STUDENT" ? groupName : undefined,
        // Признак есть только у ученика; при смене роли сервер снимает его сам
        ...(role === "STUDENT" && { isBoarding }),
        isActive,
        birthDate: birthDate ? birthDate : null,
        phone: phone ? phone : null,
        telegram: telegram ? telegram : null,
      };
      await onSubmit(user.id, payload);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || err.message || (language === "en" ? "Failed to save profile changes" : "Не удалось сохранить изменения"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-md">
      <div className="glass-modal dark:bg-slate-900/90 rounded-3xl p-4 sm:p-8 max-w-lg w-full shadow-2xl flex flex-col gap-5 animate-modal-pop">
        <div className="flex justify-between items-center pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-xl font-bold font-headline text-on-surface">
              {t("modals.editUser")}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              ID: {user.id}
            </p>
          </div>
          <button aria-label={t("modals.close")}
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <Icon className="text-lg" name="close" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${fieldId}-1`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                {t("modals.firstName")}
              </label>
              <input
                id={`${fieldId}-1`}
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium"
              />
            </div>
            <div>
              <label htmlFor={`${fieldId}-2`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                {t("modals.lastName")}
              </label>
              <input
                id={`${fieldId}-2`}
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${fieldId}-middle`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
              {t("modals.middleName")}
            </label>
            <input
              id={`${fieldId}-middle`}
              type="text"
              maxLength={100}
              value={middleName}
              onChange={(e) => setMiddleName(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium"
            />
          </div>

          <div>
            <label htmlFor={`${fieldId}-3`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
              {t("modals.email")}
            </label>
            <input
              id={`${fieldId}-3`}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${fieldId}-4`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                {t("modals.role")}
              </label>
              <select
                id={`${fieldId}-4`}
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium cursor-pointer"
              >
                <option value="STUDENT">{language === "en" ? "Student" : "Ученик (Student)"}</option>
                <option value="TEACHER">{language === "en" ? "Teacher / Faculty" : "Преподаватель (Teacher)"}</option>
                <option value="STAFF">{language === "en" ? "Staff" : "Сотрудник (Staff)"}</option>
                <option value="ADMIN">{language === "en" ? "Administrator" : "Администратор (Admin)"}</option>
                <option value="SUPERADMIN">{language === "en" ? "Directorate / Superadmin" : "Директорат (Superadmin)"}</option>
              </select>
            </div>

            <div>
              <label htmlFor={`${fieldId}-5`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                {t("modals.group")}
              </label>
              <select
                id={`${fieldId}-5`}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                disabled={role !== "STUDENT"}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium disabled:opacity-50 cursor-pointer"
              >
                <option value="">{language === "en" ? "No Class" : "Без класса"}</option>
                {ALL_GYMNASIUM_CLASSES.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} {c.specialization ? `(${c.specialization})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor={`${fieldId}-6`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                {language === "en" ? "Birth Date" : "Дата рождения"}
              </label>
              <input
                id={`${fieldId}-6`}
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium text-slate-700"
              />
            </div>

            <div>
              <label htmlFor={`${fieldId}-7`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                {language === "en" ? "Phone" : "Телефон"}
              </label>
              <input
                id={`${fieldId}-7`}
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+7 (999) 000-00-00"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-mono text-slate-700"
              />
            </div>

            <div>
              <label htmlFor={`${fieldId}-8`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                Telegram
              </label>
              <input
                id={`${fieldId}-8`}
                type="text"
                value={telegram}
                onChange={(e) => setTelegram(e.target.value)}
                placeholder="@username"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-mono text-slate-700"
              />
            </div>
          </div>

          {role === "STUDENT" && <BoardingCheckbox checked={isBoarding} onChange={setIsBoarding} />}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded text-primary focus:ring-0"
              />
              <span className="text-xs font-bold text-slate-700">{language === "en" ? "Account Active" : "Аккаунт активен"}</span>
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
              >
                {t("modals.cancel")}
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 bg-primary text-white rounded-xl font-bold hover:bg-primary-container shadow-md shadow-primary/20 disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting
                  ? (language === "en" ? "Saving..." : "Сохранение...")
                  : t("modals.save")}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

