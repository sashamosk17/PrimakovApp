import { Icon } from "../components/ui/Icon";
import React, { useId, useState } from "react";
import type { ServiceRequest } from "../types";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { matchesStatus } from "../features/requests/filter";
import type { Assignee } from "../features/requests/assignees";

const STATUS_TONE: Record<ServiceRequest["status"], string> = {
  PENDING: "bg-amber-50 text-amber-800",
  IN_PROGRESS: "bg-blue-50 text-blue-700",
  COMPLETED: "bg-green-50 text-green-700",
  CANCELLED: "bg-slate-100 text-slate-600",
};

interface RequestsViewProps {
  requests: ServiceRequest[];
  onUpdateRequest: (id: string, status: string, notes?: string, assigneeId?: string | null) => Promise<void>;
  /** STAFF (BE-76): только активная очередь, без назначения исполнителя */
  isQueueOnly?: boolean;
  /** Сотрудники, которых можно назначить */
  staff?: Assignee[];
}

// Закрытую заявку сервер не переоткрывает (BE-75)
const isClosed = (status: string) => status === "COMPLETED" || status === "CANCELLED";

export const RequestsView: React.FC<RequestsViewProps> = ({
  requests,
  onUpdateRequest,
  isQueueOnly = false,
  staff = [],
}) => {
  const { t, language } = useLanguage();
  const fieldId = useId();
  const { showToast } = useToast();
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("OPEN");
  const [editingRequest, setEditingRequest] = useState<ServiceRequest | null>(null);
  const [notesInput, setNotesInput] = useState("");
  const [assigneeInput, setAssigneeInput] = useState("");

  const filtered = requests.filter((r) => {
    if (filterType !== "ALL" && r.type !== filterType) return false;
    return matchesStatus(r.status, filterStatus);
  });

  const handleOpenResolutionModal = (req: ServiceRequest) => {
    setEditingRequest(req);
    setNotesInput(req.notes || "");
    setAssigneeInput(req.assigneeId || "");
  };

  const saveRequest = async (id: string, status: string, notes?: string, assigneeId?: string | null) => {
    try {
      await onUpdateRequest(id, status, notes, assigneeId);
      showToast("Статус и резолюция заявки сохранены", "success");
      return true;
    } catch (err) {
      const message = (err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message;
      showToast(message ?? "Не удалось сохранить заявку", "error");
      return false;
    }
  };

  const handleSaveResolution = async (newStatus?: string) => {
    if (!editingRequest) return;
    const finalStatus = newStatus || editingRequest.status;
    // Прежнего исполнителя не отправляем: сервер отклонит заблокированного и не даст сохранить заметку
    const assignee = assigneeInput !== (editingRequest.assigneeId ?? "") ? assigneeInput || null : undefined;
    const saved = await saveRequest(editingRequest.id, finalStatus, notesInput, assignee);
    // При отказе окно остаётся открытым, чтобы набранная заметка не пропала
    if (saved) setEditingRequest(null);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-3xl font-extrabold text-on-surface font-display tracking-tight">
            {t("req.title")}
          </h3>
          <p className="text-xs text-secondary mt-0.5">
            {t("req.subtitle")} • Всего заявок: {requests.length}
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {["ALL", "IT", "MAINTENANCE", "CLEANING", "OTHER"].map((type) => (
            <button
              key={type}
              onClick={() => setFilterType(type)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filterType === type
                  ? "bg-primary text-white shadow-xs"
                  : "bg-surface-container-lowest text-slate-600 hover:bg-slate-100"
              }`}
            >
              {type === "ALL" ? t("req.allCategories") : t(`req.cat.${type}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Status Bar Filter */}
      <div className="bg-surface-container-lowest p-3 rounded-2xl border border-slate-100 flex items-center gap-2 overflow-x-auto shadow-xs">
        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider ml-2 mr-1">
          Статус:
        </span>
        {[
          { id: "OPEN", label: t("req.open") },
          { id: "PENDING", label: t("req.pending"), badge: "bg-amber-50 text-amber-800" },
          { id: "IN_PROGRESS", label: t("req.inProgress"), badge: "bg-blue-50 text-blue-800" },
          { id: "COMPLETED", label: t("req.completed"), badge: "bg-green-50 text-green-800" },
          { id: "CANCELLED", label: t("req.cancelled"), badge: "bg-slate-100 text-slate-600" },
          { id: "ALL", label: t("req.allStatuses") },
        ].filter((s) => !isQueueOnly || (!isClosed(s.id) && s.id !== "ALL")).map((s) => {
          const isSelected = filterStatus === s.id;
          const count = requests.filter((r) => matchesStatus(r.status, s.id)).length;
          return (
            <button
              key={s.id}
              onClick={() => setFilterStatus(s.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                isSelected
                  ? "bg-primary text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <span>{s.label}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${isSelected ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Grid of Request Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {filtered.length === 0 ? (
          <div className="col-span-full bg-white p-12 text-center text-slate-400 rounded-3xl border border-slate-100">
            Заявки по выбранным фильтрам отсутствуют
          </div>
        ) : (
          filtered.map((req) => (
              <article
                key={req.id}
                className="bg-surface-container-lowest p-6 rounded-3xl border border-slate-100 shadow-xs flex flex-col gap-3 hover:shadow-md transition-shadow"
              >
                <div className="flex justify-between items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${STATUS_TONE[req.status]}`}>
                    {t(`req.st.${req.status}`)}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      req.priority === "URGENT" || req.priority === "HIGH" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {t(`req.pr.${req.priority}`)}
                  </span>
                </div>

                <div>
                  <p className="text-[11px] text-secondary font-semibold mb-1">
                    {[
                      t(`req.cat.${req.type}`),
                      req.roomId && `${t("req.room")} ${req.roomId}`,
                      new Date(req.createdAt).toLocaleDateString(language === "en" ? "en-GB" : "ru-RU", { day: "numeric", month: "short" }),
                    ].filter(Boolean).join(" · ")}
                  </p>
                  <h4 className="font-bold text-base text-on-surface mb-1 break-words">{req.title}</h4>
                  <p className="text-xs text-secondary leading-relaxed line-clamp-3 break-words">{req.description}</p>
                </div>

                <dl className="bg-slate-50 rounded-xl p-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
                  <dt className="text-secondary">{t("req.author")}</dt>
                  <dd className="text-on-surface font-semibold break-words">{req.creatorName || t("req.unknownAuthor")}</dd>
                  <dt className="text-secondary">{t("req.executor")}</dt>
                  <dd className={req.assigneeName ? "text-on-surface font-semibold break-words" : "text-slate-500"}>
                    {req.assigneeName || t("req.unassigned")}
                  </dd>
                </dl>

                {req.notes && (
                  <p className="text-xs text-slate-600 break-words">{t("req.resolution")}: {req.notes}</p>
                )}

                <div className="mt-auto pt-1 flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    onClick={() => handleOpenResolutionModal(req)}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Icon className="text-xs" name="tune" />
                    {isQueueOnly ? t("req.editStatus") : t("req.editAssign")}
                  </button>

                  {!isClosed(req.status) && (
                    <button
                      onClick={() => void saveRequest(req.id, "COMPLETED")}
                      className="px-2.5 py-1.5 bg-green-50 text-green-700 hover:bg-green-100 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      ✓ {t("req.markDone")}
                    </button>
                  )}
                </div>
              </article>
          ))
        )}
      </div>

      {/* Resolution & Assignee Modal */}
      {editingRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
          <div className="glass-modal animate-modal-pop rounded-3xl p-6 sm:p-8 max-w-lg w-full flex flex-col gap-4">
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-bold font-headline text-on-surface">
                  Управление заявкой #{editingRequest.id.slice(0, 8)}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 font-medium">
                  {editingRequest.title}
                </p>
              </div>
              <button aria-label={t("modals.close")}
                onClick={() => setEditingRequest(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400"
              >
                <Icon className="text-base" name="close" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className={isQueueOnly ? "hidden" : ""}>
                <label htmlFor={`${fieldId}-1`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                  {t("req.assignee")}
                </label>
                <select
                  id={`${fieldId}-1`}
                  value={assigneeInput}
                  onChange={(e) => setAssigneeInput(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium cursor-pointer"
                >
                  <option value="">Не назначен (в общей очереди)</option>
                  {/* Уволенный или заблокированный исполнитель остаётся видимым в списке */}
                  {editingRequest.assigneeId && !staff.some((s) => s.id === editingRequest.assigneeId) && (
                    <option value={editingRequest.assigneeId}>{editingRequest.assigneeName}</option>
                  )}
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`${fieldId}-2`} className="block font-bold text-slate-500 uppercase tracking-wider text-[10px] mb-1">
                  {t("req.resolveNotes")}
                </label>
                <textarea
                  id={`${fieldId}-2`}
                  rows={3}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Укажите комментарий мастера, причину неполадки или отчет о проделанной работе..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-primary font-medium"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className={isClosed(editingRequest.status) ? "hidden" : "flex gap-2"}>
                  <button
                    type="button"
                    onClick={() => handleSaveResolution("IN_PROGRESS")}
                    className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-xl font-bold cursor-pointer"
                  >
                    В работу
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveResolution("COMPLETED")}
                    className="px-3 py-1.5 bg-green-50 text-green-700 hover:bg-green-100 rounded-xl font-bold cursor-pointer"
                  >
                    Выполнена
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveResolution("CANCELLED")}
                    className="px-3 py-1.5 bg-slate-100 text-slate-600 hover:bg-slate-200 rounded-xl font-bold cursor-pointer"
                  >
                    Отклонить
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleSaveResolution()}
                  className="px-4 py-2 bg-primary text-white rounded-xl font-bold hover:bg-primary-container shadow-sm cursor-pointer"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
