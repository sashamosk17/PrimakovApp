import { Response } from "express";

/**
 * Вызывает `callback` один раз, когда обработчик завершил ответ (BE-199). Одного `finish` мало: при обрыве
 * соединения он может не прийти. `close` не годится: приходит раньше, чем обработчик ставит статус.
 */
export function onResponseEnded(res: Response, callback: () => void): void {
  let called = false;
  const once = () => {
    if (called) return;
    called = true;
    callback();
  };

  // У подставного ответа в юнит-тестах нет end — там остаётся только finish
  const end = res.end;
  if (typeof end === "function") {
    res.end = function (this: Response, ...args: unknown[]) {
      const returned = Reflect.apply(end, this, args);
      once();
      return returned;
    } as Response["end"];
  }
  res.on("finish", once);
}
