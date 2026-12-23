import { LoginProbeStore } from "../../src/infrastructure/config/LoginProbeStore";

describe("LoginProbeStore (BE-248)", () => {
  let now = 0;
  const createStore = () => new LoginProbeStore({ windowMs: 100, maxEmails: 2, maxIps: 2, now: () => now });

  beforeEach(() => {
    now = 1000;
  });

  it("пускает не больше maxEmails разных email с адреса, повторы не считает", () => {
    const store = createStore();

    expect(["a", "a", "b", "c", "a"].map((email) => store.tryAdd("ip", email))).toEqual([true, true, true, false, true]);
    expect(store.tryAdd("other-ip", "c")).toBe(true);
  });

  it("окно считается от первой пробы и не продлевается", () => {
    const store = createStore();
    store.tryAdd("ip", "a");
    now += 60;
    store.tryAdd("ip", "b");

    expect(store.retryAfterMs("ip")).toBe(40);
    now += 39;
    expect(store.tryAdd("ip", "c")).toBe(false);
    now += 1;
    expect(store.tryAdd("ip", "c")).toBe(true);
  });

  it("забытый email освобождает место", () => {
    const store = createStore();
    store.tryAdd("ip", "a");
    store.tryAdd("ip", "b");
    store.forget("ip", "a");

    expect(store.tryAdd("ip", "c")).toBe(true);
    expect(store.tryAdd("ip", "d")).toBe(false);
  });

  it("память ограничена: вытесняется адрес с самым старым окном, пустые не хранятся", () => {
    const store = createStore();
    store.tryAdd("ip-1", "a");
    store.tryAdd("ip-2", "a");
    store.tryAdd("ip-3", "a");
    expect(store.size).toBe(2);

    store.forget("ip-3", "a");
    store.forget("unknown", "a");
    expect(store.size).toBe(1);
  });
});
