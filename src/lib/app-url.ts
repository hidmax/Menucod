/**
 * Публичный адрес приложения для ссылок в письмах и реферальных URL.
 * В production переменная обязательна: молчаливый fallback на localhost
 * отправил бы пользователю нерабочую ссылку.
 */
export function getAppUrl(): string {
  const configured = process.env.APP_URL?.trim() || process.env.AUTH_URL?.trim();

  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  if (process.env.NODE_ENV !== "production") {
    return "http://localhost:3000";
  }

  throw new Error("Не задан APP_URL (или AUTH_URL). Проверьте переменные окружения.");
}
