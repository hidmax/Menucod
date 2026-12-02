/**
 * Версия политики конфиденциальности. Хранится у пользователя в момент регистрации,
 * чтобы можно было доказать, какую редакцию он принял (152-ФЗ).
 *
 * При изменении текста политики увеличьте версию: новые регистрации будут
 * фиксировать новую редакцию, а старые — останутся с прежней.
 */
export const PRIVACY_POLICY_VERSION = "2026-11-25";
export const PRIVACY_POLICY_EFFECTIVE_DATE = "25 ноября 2026 г.";
export const PRIVACY_CONTACT_EMAIL = "privacy@example.com";
export const PRIVACY_POLICY_PATH = "/privacy";
