/**
 * Адреса, с которых уже успешно входили в учётку (BE-202). Ключ — хеш пары email + IP.
 * В памяти процесса: перезапуск забывает всех. Порядок в Map — по последнему входу, поэтому при переполнении
 * первым вытесняется тот, кто дольше не входил.
 */
export class TrustedLoginStore {
  private readonly expiresAt = new Map<string, number>();

  constructor(private readonly options: { ttlMs: number; maxEntries: number; now?: () => number }) {}

  get size(): number {
    return this.expiresAt.size;
  }

  add(key: string): void {
    this.expiresAt.delete(key);
    this.expiresAt.set(key, this.now() + this.options.ttlMs);
    if (this.expiresAt.size > this.options.maxEntries) {
      const [oldest] = this.expiresAt.keys();
      this.expiresAt.delete(oldest);
    }
  }

  has(key: string): boolean {
    const expiresAt = this.expiresAt.get(key);
    if (expiresAt === undefined) return false;
    if (expiresAt > this.now()) return true;
    this.expiresAt.delete(key);
    return false;
  }

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }
}
