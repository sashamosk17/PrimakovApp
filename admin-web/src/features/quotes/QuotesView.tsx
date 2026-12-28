import { useState } from "react";
import { quoteImportApi } from "../../api/importApi";
import { getFriendlyErrorMessage } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { ExcelImportDialog } from "../../components/ExcelImportDialog";
import { Icon } from "../../components/ui/Icon";
import { useLanguage } from "../../context/LanguageContext";
import { useToast } from "../../context/ToastContext";
import type { Quote } from "../../types";
import { QuoteDialog } from "./QuoteDialog";
import { useQuotes } from "./useQuotes";

/** Список цитат для карточки «Мысль дня» в приложении (BE-270). */
export function QuotesView({ isDemoMode }: { isDemoMode: boolean }) {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const { quotes, error, reload, save, remove } = useQuotes(isDemoMode);
  /** Открытое окно: правка цитаты или, без неё, новая. */
  const [editing, setEditing] = useState<{ quote?: Quote }>();
  const [deletingId, setDeletingId] = useState<string>();
  const [isImportOpen, setIsImportOpen] = useState(false);

  const handleDelete = async (quote: Quote) => {
    if (!confirm(`${t("quotes.confirmDelete")}\n\n${quote.text}`)) return;
    setDeletingId(quote.id);
    try {
      await remove(quote.id);
      showToast(t("quotes.deleted"), "info");
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), "error");
      // Цитату мог удалить другой администратор
      void reload();
    } finally {
      setDeletingId(undefined);
    }
  };
  const action = "p-3 rounded-xl text-slate-600 cursor-pointer disabled:opacity-50";

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-3xl font-extrabold text-on-surface font-display tracking-tight flex items-center gap-3">
            <Icon className="text-primary text-3xl" name="format_quote" />
            {t("nav.quotes")}
          </h3>
          <p className="text-xs text-secondary mt-1 max-w-2xl">{t("quotes.subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
        {!isDemoMode && (
          <button type="button" onClick={() => setIsImportOpen(true)}
            className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs cursor-pointer transition-colors">
            {t("quotes.import")}
          </button>
        )}
        <button
          type="button"
          onClick={() => setEditing({})}
          className="flex items-center gap-2 px-5 py-3 bg-primary hover:bg-primary-container text-white font-bold rounded-2xl text-xs shadow-md shadow-primary/25 cursor-pointer transition-colors"
        >
          <Icon className="text-base" name="add" />
          {t("quotes.add")}
        </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-red-50 text-red-800 text-xs flex flex-wrap items-center justify-between gap-2">
          {error}
          <button type="button" onClick={() => void reload()} className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer bg-red-100">
            {t("quotes.retry")}
          </button>
        </div>
      )}
      {!quotes && !error && <p role="status" className="py-12 text-center text-xs text-slate-600">{t("quotes.loading")}</p>}
      {quotes?.length === 0 && <EmptyState icon="format_quote" title={t("quotes.empty")} description={t("quotes.emptyHint")} />}
      {quotes && quotes.length > 0 && (
        <>
          <p className="text-xs text-slate-600 font-medium">{t("quotes.total")}: {quotes.length}</p>
          <ul className="bg-surface-container-lowest rounded-3xl border border-slate-100 shadow-xs divide-y divide-slate-100">
            {quotes.map(quote => (
              <li key={quote.id} className="p-4 sm:px-6 flex items-start justify-between gap-3">
                <figure className="min-w-0">
                  <blockquote className="text-sm font-semibold text-on-surface leading-relaxed break-words">{quote.text}</blockquote>
                  <figcaption className="text-xs text-slate-600 mt-1 break-words">{quote.author ?? t("quotes.noAuthor")}</figcaption>
                  {quote.textEn ? (
                    <p className="text-xs text-slate-600 mt-1 break-words">
                      EN · <span lang="en">{quote.textEn}{quote.authorEn && ` — ${quote.authorEn}`}</span>
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 mt-1">{t("quotes.noTranslation")}</p>
                  )}
                </figure>
                <div className="flex shrink-0">
                  <button type="button" aria-label={`${t("quotes.edit")}: ${quote.text}`} onClick={() => setEditing({ quote })}
                    className={action + " hover:bg-slate-100"}>
                    <Icon name="edit" />
                  </button>
                  <button type="button" aria-label={`${t("quotes.delete")}: ${quote.text}`} disabled={deletingId === quote.id}
                    onClick={() => void handleDelete(quote)} className={action + " hover:bg-red-50 hover:text-red-700"}>
                    <Icon name="delete" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {isImportOpen && (
        <ExcelImportDialog
          title={t("quotes.importTitle")}
          templateName="quotes-template.xlsx"
          api={quoteImportApi}
          describeResult={({ created, skipped }) =>
            `${t("quotes.importDone")}: ${created}. ${t("quotes.importSkipped")}: ${skipped}.`}
          onImported={() => void reload()}
          onClose={() => setIsImportOpen(false)}
        />
      )}

      {editing && (
        <QuoteDialog
          quote={editing.quote}
          onSave={input => save(editing.quote?.id, input)}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}
