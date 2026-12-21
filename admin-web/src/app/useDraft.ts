import { useState } from "react";
import { clearDraft, emptyDraft, readDraft, saveDraft, type Draft } from "./draft";

export function useDraft() {
  const [draft, setDraft] = useState(readDraft);
  const change = (field: keyof Draft) => (value: string) => {
    const next = { ...draft, [field]: value };
    saveDraft(next);
    setDraft(next);
  };
  return {
    ...draft,
    setTitle: change("title"),
    setCategory: change("category"),
    setTargetAudience: change("targetAudience"),
    setContent: change("content"),
    resetDraft() {
      clearDraft();
      setDraft(emptyDraft);
    },
  };
}
