const MAX_KOPECKS = 2_147_483_647;
const RUBLES_PATTERN = /^\d{1,8}(?:[.,]\d{1,2})?$/;

export function rublesToKopecks(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!RUBLES_PATTERN.test(normalized)) {
    throw new Error("Введите сумму в рублях с точностью до копеек.");
  }

  const [rubles, fraction = ""] = normalized.split(".");
  const kopecks = Number(rubles) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(kopecks) || kopecks > MAX_KOPECKS) {
    throw new Error("Сумма превышает допустимый лимит.");
  }
  return kopecks;
}

export function kopecksToRubles(value: number | null): string {
  if (value === null) return "";
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_KOPECKS) {
    throw new Error("Некорректная сумма в копейках.");
  }
  return `${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}

export function normalizeMenuSearch(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("ru-RU").replaceAll("ё", "е");
}
