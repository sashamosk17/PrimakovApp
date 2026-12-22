import { TrustedLoginStore } from "../../src/infrastructure/config/TrustedLoginStore";

describe("TrustedLoginStore (BE-202)", () => {
  let now = 0;
  const createStore = () => new TrustedLoginStore({ ttlMs: 100, maxEntries: 2, now: () => now });

  beforeEach(() => {
    now = 1000;
  });

  it("доверие истекает ровно через TTL, повторный вход его продлевает", () => {
    const store = createStore();
    store.add("a");
    now += 60;
    store.add("a");
    now += 99;
    expect(store.has("a")).toBe(true);
    now += 1;
    expect(store.has("a")).toBe(false);
  });

  it("при переполнении вытесняется тот, кто дольше не входил", () => {
    const store = createStore();
    store.add("a");
    store.add("b");
    store.add("a");
    store.add("c");

    expect(["a", "b", "c"].map((key) => store.has(key))).toEqual([true, false, true]);
    expect(store.size).toBe(2);
  });

  it("проверка просроченной записи освобождает память", () => {
    const store = createStore();
    store.add("a");
    now += 100;
    store.has("a");

    expect(store.size).toBe(0);
  });
});
