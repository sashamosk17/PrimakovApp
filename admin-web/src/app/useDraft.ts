import { useState } from "react";
import { clearDraft, emptyDraft, readDraft, saveDraft, type Draft } from "./draft";

export function useDraft() {
  const [draft, setDraft] = useState(readDraft);
  const update = (changes: Partial<Draft>) => {
    const next = { ...draft, ...changes };
    saveDraft(next);
    setDraft(next);
  };
  const change = (field: "title" | "category" | "content" | "titleEn" | "contentEn") => (value: string) => update({ [field]: value });
  return {
    ...draft,
    setTitle: change("title"),
    setCategory: change("category"),
    setContent: change("content"),
    setTitleEn: change("titleEn"),
    setContentEn: change("contentEn"),
    setAudience: ({ roles, classes, expiresOn }: Pick<Draft, "roles" | "classes" | "expiresOn">) =>
      update({ roles, classes, expiresOn }),
    resetDraft() {
      clearDraft();
      setDraft(emptyDraft);
    },
  };
}
