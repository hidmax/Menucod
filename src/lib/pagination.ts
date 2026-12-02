export type SearchParams = Record<string, string | string[] | undefined>;

export function queryValue(params: SearchParams, key: string) {
  const value = params[key];
  return typeof value === "string" ? value : undefined;
}

export function pageNumber(value: string | null | undefined) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function paginationWindow(requested: number, total: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(requested, pages);
  return { page, pages, total, skip: (page - 1) * size, take: size };
}

export function pageHref(path: string, params: SearchParams, key: string, page: number) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (typeof value === "string" && name !== key) query.set(name, value);
  }
  if (page > 1) query.set(key, String(page));
  return query.size ? `${path}?${query}` : path;
}
