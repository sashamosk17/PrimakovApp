import { useState, type FormEvent } from "react";
import { getFriendlyErrorMessage } from "../../api/client";
import { Dialog } from "../../components/ui/Dialog";
import { Field } from "../../components/ui/Field";
import { useLanguage } from "../../context/LanguageContext";
import type { Quote } from "../../types";
import type { QuoteInput } from "./useQuotes";

// Пределы те же, что в backend quoteSchemas.ts
const TEXT_MAX = 500;
const AUTHOR_MAX = 120;

interface Props {
  /** Не задана — новая цитата. */
  quote?: Quote;
  onSave: (input: QuoteInput) => Promise<void>;
  onClose: () => void;
}

export function QuoteDialog({ quote, onSave, onClose }: Props) {
  const { t } = useLanguage();
  const [text, setText] = useState(quote?.text ?? "");
  const [textEn, setTextEn] = useState(quote?.textEn ?? "");
  const [author, setAuthor] = useState(quote?.author ?? "");
  const [authorEn, setAuthorEn] = useState(quote?.authorEn ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return setError(t("quotes.textRequired"));
    setSaving(true);
    setError(undefined);
    try {
      await onSave({ text: text.trim(), textEn: textEn.trim(), author: author.trim(), authorEn: authorEn.trim() });
      onClose();
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
      setSaving(false);
    }
  };
  const button = "px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50";
  const input = "w-full px-3 py-2.5 border border-slate-200 rounded-xl text-sm bg-white";

  return (
    <Dialog titleId="quote-title" onDismiss={() => { if (!saving) onClose(); }}>
      <form onSubmit={event => void submit(event)} className="glass-modal rounded-3xl p-4 sm:p-6 w-[28rem] max-w-full max-h-[90dvh] overflow-y-auto space-y-4">
        <h3 id="quote-title" className="font-bold text-base text-slate-800">
          {t(quote ? "quotes.editTitle" : "quotes.newTitle")}
        </h3>
        <Field label={t("quotes.text")}>
          <textarea required rows={3} maxLength={TEXT_MAX} value={text} onChange={e => setText(e.target.value)} className={input} />
        </Field>
        <Field label={t("quotes.textEn")}>
          <textarea lang="en" rows={3} maxLength={TEXT_MAX} value={textEn} onChange={e => setTextEn(e.target.value)} className={input} />
        </Field>
        <Field label={t("quotes.author")}>
          <input type="text" maxLength={AUTHOR_MAX} value={author} onChange={e => setAuthor(e.target.value)} className={input} />
        </Field>
        <Field label={t("quotes.authorEn")}>
          <input type="text" lang="en" maxLength={AUTHOR_MAX} value={authorEn} onChange={e => setAuthorEn(e.target.value)} className={input} />
        </Field>
        {error && <p role="alert" className="p-3 rounded-xl bg-red-50 text-red-800 text-xs">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className={button + " text-slate-600 hover:bg-slate-100"}>
            {t("modals.cancel")}
          </button>
          <button type="submit" disabled={saving} className={button + " bg-primary text-white"}>
            {t(saving ? "quotes.saving" : "modals.save")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
