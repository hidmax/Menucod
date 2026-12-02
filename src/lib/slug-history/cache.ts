/**
 * Кэш slug_history за интерфейсом SlugCache.
 *
 * Сейчас реализован in-memory (одна нода/VPS). При переходе на несколько инстансов или
 * PaaS/serverless замените на Redis-реализацию (например, Upstash) без изменения бизнес-логики:
 * resolver, proxy и инвалидация работают только через этот интерфейс.
 *
 * Осознанное ограничение in-memory: на serverless/edge-функциях кэш у каждого инстанса свой
 * (и теряется при холодном старте), на PaaS с несколькими нодами — не консистентен между ними.
 */

/** Найденный алиас живёт в кэше час — смена slug в админке инвалидирует его досрочно. */
export const SLUG_CACHE_TTL_MS = 60 * 60 * 1000;

/** «Не найден» кэшируется короче: новый slug может появиться вот-вот. */
export const SLUG_MISS_TTL_MS = 5 * 60 * 1000;

/** Маркер «такого slug нет» в значении кэша. Не может совпасть с реальным slug (там только [a-z0-9-]). */
export const SLUG_NOT_FOUND = "__slug_history_not_found__";

export interface SlugCache {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<void>;
  deleteAll(): Promise<void>;
}

export class InMemorySlugCache implements SlugCache {
  readonly #entries = new Map<string, { value: string; expiresAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  async get(key: string): Promise<string | undefined> {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    if (this.now() >= entry.expiresAt) {
      this.#entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlMs = SLUG_CACHE_TTL_MS): Promise<void> {
    this.#entries.set(key, { value, expiresAt: this.now() + ttlMs });
  }

  async delete(key: string): Promise<void> {
    this.#entries.delete(key);
  }

  async deleteAll(): Promise<void> {
    this.#entries.clear();
  }
}
