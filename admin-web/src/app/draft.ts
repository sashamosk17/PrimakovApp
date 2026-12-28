const key = "primakov_announcement_draft";
export const emptyDraft = {
  title: "", category: "Кампус", content: "", titleEn: "", contentEn: "",
  // аудитория хранится вместе с текстом: иначе восстановленный черновик ушёл бы всем
  roles: [] as string[], classes: [] as string[], expiresOn: "",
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
    const { title, category, content, roles = [], classes = [], expiresOn = "",
      titleEn = "", contentEn = "" } = draft;
    const strings = (list: unknown) => Array.isArray(list) && list.every(item => typeof item === "string");
    if (owner === localStorage.getItem("primakov_admin_user")
      && [title, category, content, titleEn, contentEn, expiresOn].every(value => typeof value === "string")
      && strings(roles) && strings(classes)) {
      return { title, category, content, titleEn, contentEn, roles, classes, expiresOn };
    }
  } catch {
    // Ignore damaged data from a previous page load.
  }
  clearDraft();
  return emptyDraft;
}

export function saveDraft(draft: Draft) {
  if (!draft.title && !draft.content && !draft.titleEn && !draft.contentEn && draft.category === emptyDraft.category
    && !draft.roles.length && !draft.classes.length && !draft.expiresOn) return clearDraft();
  const owner = localStorage.getItem("primakov_admin_user");
  sessionStorage.setItem(key, JSON.stringify({ owner, draft }));
}

export function hasDraft() {
  return readDraft() !== emptyDraft;
}
