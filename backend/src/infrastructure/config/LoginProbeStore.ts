/**
 * Разные email, в которые пытались войти с одного адреса за окно (BE-248). Ключи — хеши. В памяти процесса.
 * Порядок в Map — по началу окна: первым вытесняется и истекает самое старое.
 */
export class LoginProbeStore {
  private readonly windows = new Map<string, { expiresAt: number; emails: Set<string>; full: boolean }>();

  constructor(
    private readonly options: {
      windowMs: number;
      maxEmails: number;
      maxIps: number;
      /** Первый отказ за окно. */
      onLimit?: () => void;
      now?: () => number;
    }
  ) {}

  get size(): number {
    return this.windows.size;
  }

  /** false — предел исчерпан, а этого email среди уже учтённых нет. */
  tryAdd(ipKey: string, emailKey: string): boolean {
    const { maxEmails, onLimit } = this.options;
    const window = this.current(ipKey) ?? this.open(ipKey);
    const { emails } = window;
    if (emails.has(emailKey)) return true;
    if (emails.size >= maxEmails) {
      if (!window.full) onLimit?.();
      window.full = true;
      return false;
    }
    emails.add(emailKey);
    return true;
  }

  forget(ipKey: string, emailKey: string): void {
    const window = this.current(ipKey);
    if (!window) return;
    window.emails.delete(emailKey);
    if (window.emails.size === 0) this.windows.delete(ipKey);
  }

  retryAfterMs(ipKey: string): number {
    const window = this.current(ipKey);
    return window ? window.expiresAt - this.now() : 0;
  }

  private current(ipKey: string) {
    const window = this.windows.get(ipKey);
    return window && window.expiresAt > this.now() ? window : undefined;
  }

  private open(ipKey: string) {
    const window = { expiresAt: this.now() + this.options.windowMs, emails: new Set<string>(), full: false };
    this.windows.delete(ipKey);
    this.windows.set(ipKey, window);
    this.evict();
    return window;
  }

  private evict(): void {
    for (const [key, { expiresAt }] of this.windows) {
      if (expiresAt > this.now() && this.windows.size <= this.options.maxIps) return;
      this.windows.delete(key);
    }
  }

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }
}
