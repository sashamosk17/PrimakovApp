/** Фиксирует только часы (`Date`): таймеры остаются настоящими, иначе supertest зависает. Снимать — `jest.useRealTimers()`. */
export const freezeTime = (iso: string): void => {
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: [
      "nextTick", "setImmediate", "clearImmediate", "setTimeout", "clearTimeout",
      "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance",
    ],
  });
};
