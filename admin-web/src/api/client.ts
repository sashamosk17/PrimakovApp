import axios from "axios";

declare module "axios" {
  interface AxiosRequestConfig {
    /** Сбой не показывать всплывающим сообщением: экран обходится без этих данных. */
    silent?: boolean;
  }
}

import { endpoint, endSession } from "../app/session";

export const apiClient = axios.create({
  baseURL: endpoint(import.meta.env.VITE_API_URL, import.meta.env.DEV),
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Request interceptor to attach JWT token and ensure fresh baseURL
apiClient.interceptors.request.use((config) => {

  const token = localStorage.getItem("primakov_admin_token");
  // Явно переданный заголовок (вход с временным паролем) не перезаписываем сохранённым токеном
  if (config.url !== "/auth/login" && token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor to handle errors gracefully
export function getFriendlyErrorMessage(error: any): string {
  if (!error.response) {
    if (error.code === "ECONNABORTED") {
      return "Превышено время ожидания ответа от сервера.";
    }
    return "Не удалось подключиться к серверу гимназии. Проверьте подключение к сети.";
  }

  const status = error.response.status;
  const backendMessage = error.response.data?.error?.message;

  if (backendMessage && typeof backendMessage === "string") {
    return backendMessage;
  }

  switch (status) {
    case 400:
      return "Некорректные параметры запроса или невалидные данные.";
    case 401:
      return "Сессия истекла или недействительна. Выполните повторный вход.";
    case 403:
      return "Доступ запрещен: недостаточно прав администратора.";
    case 404:
      return "Запрашиваемый объект не найден на сервере.";
    case 409:
      return "Конфликт данных: запись с такими параметрами уже существует.";
    case 500:
      return "Внутренняя ошибка сервера гимназии. Служба IT уведомлена.";
    default:
      return `Ошибка сервера (${status}). Пожалуйста, повторите попытку.`;
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isCancel(error)) return Promise.reject(error);
    const token = localStorage.getItem("primakov_admin_token");
    const authorization = error.config?.headers?.Authorization;
    if (authorization && authorization !== "Bearer " + token) return Promise.reject(error);
    if (error.response?.status === 401 && token && authorization) endSession();

    // Dispatch global event for Toasts
    if (typeof window !== "undefined" && !error.config?.silent) {
      const friendlyMsg = getFriendlyErrorMessage(error);
      window.dispatchEvent(
        new CustomEvent("primakov:api-error", {
          detail: {
            message: friendlyMsg,
            status: error.response?.status,
          },
        })
      );
    }

    return Promise.reject(error);
  }
);
