import { useState } from "react";
import { apiClient } from "../api/client";
import { useLanguage } from "../context/LanguageContext";

/** Требования к паролю — те же, что проверяет сервер (passwordPolicy.ts). */
const RULES = [
  // bcrypt учитывает 72 байта UTF-8 — как на сервере
  { test: (p: string) => p.length >= 10 && new TextEncoder().encode(p).length <= 72, ru: "от 10 символов (до 72 байт)", en: "10+ characters (up to 72 bytes)" },
  { test: (p: string) => /[A-Z]/.test(p), ru: "заглавная латинская буква", en: "an uppercase letter" },
  { test: (p: string) => /[a-z]/.test(p), ru: "строчная латинская буква", en: "a lowercase letter" },
  { test: (p: string) => /[0-9]/.test(p), ru: "цифра", en: "a number" },
];

type Props = {
  /** Временный пароль, которым только что вошли, — повторно не спрашиваем. */
  currentPassword: string;
  /** Токен входа: в localStorage он попадает только после смены пароля. */
  loginToken: string;
  onChanged: (newToken: string) => void;
  onCancel: () => void;
};

/** Обязательная смена временного пароля при первом входе (ACC-01). */
export function ForcedPasswordChange({ currentPassword, loginToken, onChanged, onCancel }: Props) {
  const { language } = useLanguage();
  const isEn = language === "en";
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allRulesPass = RULES.every((r) => r.test(newPassword));
  const matches = newPassword.length > 0 && newPassword === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allRulesPass || !matches) return;
    setError(null);
    setIsSaving(true);
    try {
      const res = await apiClient.put(
        "/users/me/password",
        { currentPassword, newPassword },
        { headers: { Authorization: `Bearer ${loginToken}` } }
      );
      onChanged(res.data.data.token);
    } catch (err: any) {
      const details = err?.response?.data?.error?.details as Array<{ message: string }> | undefined;
      setError(details?.[0]?.message || err?.response?.data?.error?.message || (isEn ? "Failed to change password" : "Не удалось сменить пароль"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-surface p-4">
      <div className="bg-surface-container-lowest rounded-3xl p-8 sm:p-10 max-w-md w-full shadow-2xl border border-slate-100 animate-in fade-in duration-200">
        <div className="mb-6">
          <span className="material-symbols-outlined text-amber-600 bg-amber-50 rounded-2xl p-2.5 mb-3 inline-block">lock_reset</span>
          <h2 className="text-xl font-black text-on-surface font-headline tracking-tight">
            {isEn ? "Set your own password" : "Задайте свой пароль"}
          </h2>
          <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
            {isEn
              ? "You signed in with a temporary password issued by the administration. Choose a new one to continue."
              : "Вы вошли по временному паролю от администрации. Чтобы продолжить, придумайте новый."}
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-5 p-3.5 rounded-2xl bg-red-50 text-red-800 text-xs font-medium border border-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="new-password" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              {isEn ? "New password" : "Новый пароль"}
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <ul className="mt-2 grid grid-cols-2 gap-1">
              {RULES.map((r) => {
                const ok = r.test(newPassword);
                return (
                  <li key={r.en} className={`flex items-center gap-1 text-[10px] ${ok ? "text-emerald-700" : "text-slate-400"}`}>
                    <span className="material-symbols-outlined text-xs">{ok ? "check_circle" : "radio_button_unchecked"}</span>
                    {isEn ? r.en : r.ru}
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            <label htmlFor="confirm-password" className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
              {isEn ? "Repeat password" : "Повторите пароль"}
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {confirmPassword.length > 0 && !matches && (
              <p className="mt-1 text-[10px] text-rose-600">{isEn ? "Passwords do not match" : "Пароли не совпадают"}</p>
            )}
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-3 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
            >
              {isEn ? "Sign out" : "Выйти"}
            </button>
            <button
              type="submit"
              disabled={isSaving || !allRulesPass || !matches}
              className="flex-1 py-3 text-xs font-bold text-white bg-primary rounded-xl shadow-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSaving ? (isEn ? "Saving…" : "Сохраняем…") : isEn ? "Save and continue" : "Сохранить и продолжить"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
