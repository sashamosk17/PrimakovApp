import { apiClient, getFriendlyErrorMessage } from "../../api/client";
import { downloadXlsx } from "../../api/downloadXlsx";
import type { Survey, SurveyInput, SurveyResults } from "../../types";

export interface SurveyApi {
  list: () => Promise<Survey[]>;
  /** Без id — новый опрос. */
  save: (id: string | undefined, input: SurveyInput) => Promise<void>;
  remove: (id: string) => Promise<void>;
  publish: (id: string) => Promise<void>;
  getResults: (id: string) => Promise<SurveyResults>;
  setCommentHidden: (id: string, commentId: string, isHidden: boolean) => Promise<void>;
  /** Нет в демо-режиме: файл собирает сервер. */
  download?: (id: string, lang: string) => Promise<void>;
}

// Ошибку показывает сам экран, поэтому всплывающее сообщение отключено
const silent = { silent: true };
const BASE = "/admin/surveys";

export const surveyApi: SurveyApi = {
  list: async () => (await apiClient.get(BASE, silent)).data.data,
  save: async (id, input) => {
    await (id ? apiClient.put(`${BASE}/${id}`, input, silent) : apiClient.post(BASE, input, silent));
  },
  remove: async id => { await apiClient.delete(`${BASE}/${id}`, silent); },
  publish: async id => { await apiClient.post(`${BASE}/${id}/publish`, {}, silent); },
  getResults: async id => (await apiClient.get(`${BASE}/${id}/results`, silent)).data.data,
  setCommentHidden: async (id, commentId, isHidden) => {
    await apiClient.patch(`${BASE}/${id}/comments/${commentId}`, { isHidden }, silent);
  },
  download: async (id, lang) => {
    const result = await downloadXlsx(`${BASE}/${id}/results/export`, { lang }, "teaching-survey.xlsx");
    if (!result.ok) throw result.error;
  },
};

/** Пока диалог открыт, опрос мог начаться: сервер отвечает кодом, показываем свой текст. */
export function surveyError(error: unknown, t: (key: string) => string): string {
  const code = (error as { response?: { data?: { error?: { code?: string } } } }).response?.data?.error?.code;
  if (code === "SURVEY_STARTED") return t("surveys.started");
  if (code === "SURVEY_ENDS_IN_PAST") return t("surveys.endsInPast");
  return getFriendlyErrorMessage(error);
}
