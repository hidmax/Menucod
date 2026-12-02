import type { PrismaClient } from "@prisma/client";

import {
  InMemorySlugCache,
  SLUG_MISS_TTL_MS,
  SLUG_NOT_FOUND,
  SLUG_CACHE_TTL_MS,
  type SlugCache,
} from "./cache";

/** Только то, что резолверу нужно от базы, — чтобы тесты подменяли эти два запроса. */
export type SlugLookupDb = Pick<PrismaClient, "venue" | "slugHistory">;

const CACHE_PREFIX = "slug_history:";

let defaultCache: SlugCache | null = null;
function cache(): SlugCache {
  defaultCache ??= new InMemorySlugCache();
  return defaultCache;
}

// Счётчики сбрасываются после каждого окна лога. Только для мониторинга, не для бизнес-логики.
const stats = { hit: 0, miss: 0, error: 0, directHit: 0 };

export const SLUG_CACHE_STATS_WINDOW_MS = 60_000;

let statsTimerStarted = false;
function ensureStatsTimer(): void {
  if (statsTimerStarted || process.env.NODE_ENV !== "production") return;
  statsTimerStarted = true;
  // unref: таймер не должен держать процесс живым.
  const timer = setInterval(() => {
    console.log(
      JSON.stringify({
        event: "slug_cache_stats",
        hit: stats.hit,
        miss: stats.miss,
        error: stats.error,
        direct_hit: stats.directHit,
        window_sec: SLUG_CACHE_STATS_WINDOW_MS / 1000,
      }),
    );
    stats.hit = 0;
    stats.miss = 0;
    stats.error = 0;
    stats.directHit = 0;
  }, SLUG_CACHE_STATS_WINDOW_MS);
  timer.unref?.();
}

function warnCacheError(operation: string, error: unknown): void {
  stats.error += 1;
  // Без PII и без stack trace: сообщение ошибки соединения достаточно.
  console.error(
    JSON.stringify({
      event: "slug_cache_error",
      operation,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
}

/**
 * Резолвит устаревший/алиасный slug в актуальный через slug_history (cache-aside).
 * Возвращает актуальный slug или null, если записи нет / заведение удалено / slug уже актуален.
 * Не падает при недоступности кэша: тогда идёт прямой запрос в БД, как раньше.
 */
export type ResolveSlugOptions = {
  /** false — не кэшировать «не найден». Прокси не может кэшировать его:
   *  прокси собран отдельным бандлом, и инвалидация из API до него не доходит. */
  cacheNotFound?: boolean;
};

export async function resolveSlug(
  slug: string,
  db: SlugLookupDb,
  store: SlugCache = cache(),
  options: ResolveSlugOptions = {},
): Promise<{ currentSlug: string } | null> {
  ensureStatsTimer();
  const key = `${CACHE_PREFIX}${slug}`;

  try {
    const cached = await store.get(key);
    if (cached !== undefined) {
      stats.hit += 1;
      return cached === SLUG_NOT_FOUND ? null : { currentSlug: cached };
    }
  } catch (error) {
    warnCacheError("get", error);
  }

  stats.miss += 1;
  const historical = await db.slugHistory.findUnique({
    where: { oldSlug: slug },
    select: {
      venue: {
        select: {
          slug: true,
          deletedAt: true,
          organization: { select: { deletedAt: true } },
        },
      },
    },
  });

  if (
    historical &&
    !historical.venue.deletedAt &&
    !historical.venue.organization.deletedAt &&
    historical.venue.slug !== slug
  ) {
    const currentSlug = historical.venue.slug;
    try {
      await store.set(key, currentSlug, SLUG_CACHE_TTL_MS);
    } catch (error) {
      warnCacheError("set", error);
    }
    return { currentSlug };
  }

  if (options.cacheNotFound !== false) {
    try {
      await store.set(key, SLUG_NOT_FOUND, SLUG_MISS_TTL_MS);
    } catch (error) {
      warnCacheError("set", error);
    }
  }
  return null;
}

/** Инвалидирует кэш конкретного slug. Никогда не бросает: кэш — не точка отказа. */
export async function invalidateSlug(slug: string, store: SlugCache = cache()): Promise<void> {
  try {
    await store.delete(`${CACHE_PREFIX}${slug}`);
  } catch (error) {
    warnCacheError("delete", error);
  }
}

/** Полная инвалидация (архивирование заведения, миграции). Никогда не бросает. */
export async function invalidateAll(store: SlugCache = cache()): Promise<void> {
  try {
    await store.deleteAll();
  } catch (error) {
    warnCacheError("deleteAll", error);
  }
}

export type ProxyRouteDecision =
  { kind: "render" } | { kind: "redirect"; targetSlug: string } | { kind: "notFound" };

/**
 * Решение прокси для публичного маршрута `/r/[slug]`:
 * 1) прямой slug — рендерим сразу, slug_history не трогаем и кэш не читаем;
 * 2) устаревший/алиасный slug — 301 на актуальный;
 * 3) иначе — 404 прямо из прокси (страница не рендерится).
 */
export async function resolvePublicProxyRoute(
  slug: string,
  db: SlugLookupDb,
  store: SlugCache = cache(),
): Promise<ProxyRouteDecision> {
  const venue = await db.venue.findUnique({
    where: { slug },
    select: { id: true, deletedAt: true, organization: { select: { deletedAt: true } } },
  });
  if (venue && !venue.deletedAt && !venue.organization.deletedAt) {
    stats.directHit += 1;
    return { kind: "render" };
  }
  // «Не найден» в прокси не кэшируется: прокси — отдельный бандл, инвалидация из API
  // в его память не попадает. Кэшируются только найденные редиректы — они всегда
  // сходятся по цепочке к актуальному slug, поэтому устаревший кэш безопасен.
  const resolved = await resolveSlug(slug, db, store, { cacheNotFound: false });
  // Не найдено ни как заведение, ни как устаревший slug — честный 404 из прокси.
  // Иначе Next 16 отдаст 404-страницу со статусом 200 (stream-meta quirk).
  return resolved ? { kind: "redirect", targetSlug: resolved.currentSlug } : { kind: "notFound" };
}

/** Счётчики для лога `slug_cache_stats`. */
export function _getStatsForTests() {
  return { ...stats };
}

export function _resetStatsForTests(): void {
  stats.hit = 0;
  stats.miss = 0;
  stats.error = 0;
  stats.directHit = 0;
}
