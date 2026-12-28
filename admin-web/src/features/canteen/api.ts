import { apiClient, getFriendlyErrorMessage } from "../../api/client";
import type { CanteenWeek, Dish, DishInput, MenuPreset, PlanItem } from "../../types";

export interface AssignInput { from: string; to: string; presetIds: string[]; overwrite: boolean }
export interface PresetInput { name: string; items: PlanItem[] }

export interface CanteenApi {
  getDishes: () => Promise<Dish[]>;
  /** Без id — новое блюдо. */
  saveDish: (id: string | undefined, input: DishInput) => Promise<void>;
  removeDish: (id: string) => Promise<void>;
  /** Нет в демо-режиме: загружать некуда. */
  uploadPhoto?: (file: File) => Promise<string>;
  getPresets: () => Promise<MenuPreset[]>;
  /** Возвращает id сохранённого меню. */
  savePreset: (id: string | undefined, input: PresetInput) => Promise<string>;
  removePreset: (id: string) => Promise<void>;
  getWeeks: (from: string, count: number) => Promise<CanteenWeek[]>;
  saveWeek: (weekStart: string, items: PlanItem[]) => Promise<void>;
  assign: (input: AssignInput) => Promise<{ filled: number; skipped: number }>;
}

// Ошибку показывает сам экран, поэтому всплывающее сообщение отключено
const silent = { silent: true };
const BASE = "/admin/canteen";
const data = async <T>(request: Promise<{ data: { data: T } }>): Promise<T> => (await request).data.data;

export const canteenApi: CanteenApi = {
  getDishes: () => data(apiClient.get(`${BASE}/dishes`, silent)),
  saveDish: async (id, input) => {
    await (id ? apiClient.put(`${BASE}/dishes/${id}`, input, silent) : apiClient.post(`${BASE}/dishes`, input, silent));
  },
  removeDish: async id => { await apiClient.delete(`${BASE}/dishes/${id}`, silent); },
  uploadPhoto: async file => {
    const { url } = await data<{ url: string }>(apiClient.post(`${BASE}/dishes/photo`, file, {
      headers: { "Content-Type": "application/octet-stream" }, timeout: 120000, silent: true,
    }));
    return url;
  },
  getPresets: () => data(apiClient.get(`${BASE}/presets`, silent)),
  savePreset: async (id, input) => (await data<MenuPreset>(
    id ? apiClient.put(`${BASE}/presets/${id}`, input, silent) : apiClient.post(`${BASE}/presets`, input, silent)
  )).id,
  removePreset: async id => { await apiClient.delete(`${BASE}/presets/${id}`, silent); },
  getWeeks: (from, count) => data(apiClient.get(`${BASE}/weeks`, { params: { from, count }, silent: true })),
  saveWeek: async (weekStart, items) => { await apiClient.put(`${BASE}/weeks/${weekStart}`, { items }, silent); },
  assign: input => data(apiClient.post(`${BASE}/weeks/assign`, input, silent)),
};

/** Занятое название сервер отдаёт как 409 с английским текстом: показываем свой. */
export function canteenError(error: unknown, t: (key: string) => string): string {
  const status = (error as { response?: { status?: number } }).response?.status;
  return status === 409 ? t("canteen.nameTaken") : getFriendlyErrorMessage(error);
}
