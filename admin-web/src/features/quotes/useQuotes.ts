import { useCallback, useEffect, useState } from "react";
import { apiClient, getFriendlyErrorMessage } from "../../api/client";
import { MOCK_QUOTES } from "../../data/mockData";
import type { Quote } from "../../types";

export type QuoteInput = { text: string; textEn: string; author: string; authorEn: string };

// Ошибку показывает сам экран, поэтому всплывающее сообщение отключено
const silent = { silent: true };

/** Список «Мысли дня». `quotes` не задан, пока список не загружен. */
export function useQuotes(isDemoMode: boolean) {
  const [quotes, setQuotes] = useState<Quote[] | undefined>(isDemoMode ? MOCK_QUOTES : undefined);
  const [error, setError] = useState<string>();

  const reload = useCallback(async () => {
    if (isDemoMode) return;
    setError(undefined);
    try {
      const res = await apiClient.get("/quotes", silent);
      setQuotes(res.data.data);
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  }, [isDemoMode]);

  useEffect(() => { void reload(); }, [reload]);

  const save = async (id: string | undefined, input: QuoteInput): Promise<void> => {
    if (isDemoMode) {
      const fields = {
        text: input.text, textEn: input.textEn || null, author: input.author || null, authorEn: input.authorEn || null,
      };
      setQuotes((prev = []) => id
        ? prev.map(quote => quote.id === id ? { ...quote, ...fields } : quote)
        : [...prev, { id: `quote-${Date.now()}`, createdAt: new Date().toISOString(), ...fields }]);
      return;
    }
    await (id ? apiClient.put(`/quotes/${id}`, input, silent) : apiClient.post("/quotes", input, silent));
    await reload();
  };

  const remove = async (id: string): Promise<void> => {
    if (!isDemoMode) await apiClient.delete(`/quotes/${id}`, silent);
    setQuotes((prev = []) => prev.filter(quote => quote.id !== id));
  };

  return { quotes, error, reload, save, remove };
}
