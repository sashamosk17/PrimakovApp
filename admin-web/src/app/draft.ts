const key = "primakov_announcement_draft";
export const emptyDraft = {
  title: "", category: "Кампус", targetAudience: "Всем учащимся и учителям", content: "",
};
export type Draft = typeof emptyDraft;

export function clearDraft() {
  sessionStorage.removeItem(key);
}

export function readDraft(): Draft {
  const raw = sessionStorage.getItem(key);
  if (!raw) return emptyDraft;
  try {
    const { owner, draft } = JSON.parse(raw);
    if (owner === localStorage.getItem("primakov_admin_user")
      && Object.keys(emptyDraft).every(field => typeof draft[field] === "string")) {
      return draft;
    }
  } catch {
    // Ignore damaged data from a previous page load.
  }
  clearDraft();
  return emptyDraft;
}

export function saveDraft(draft: Draft) {
  if (!draft.title && !draft.content && draft.category === emptyDraft.category &&
      draft.targetAudience === emptyDraft.targetAudience) return clearDraft();
  const owner = localStorage.getItem("primakov_admin_user");
  sessionStorage.setItem(key, JSON.stringify({ owner, draft }));
}

export function hasDraft() {
  return readDraft() !== emptyDraft;
}
