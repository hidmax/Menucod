import type {
  BillingPlan,
  GlobalRole,
  InvoiceStatus,
  SubscriptionStatus,
  VenueAccessRole,
} from "@prisma/client";

export const GLOBAL_ROLE_LABELS: Record<GlobalRole, string> = {
  OWNER: "Владелец платформы",
  STAFF_MANAGER: "Менеджер платформы",
  PARTNER: "Партнёр",
  AGENT: "Агент",
  CLIENT: "Клиент",
};

export const VENUE_ACCESS_ROLE_LABELS: Record<VenueAccessRole, string> = {
  CLIENT_OWNER: "Владелец заведения",
  PARTNER_MANAGER: "Партнёр-менеджер",
  STAFF: "Сотрудник",
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  TRIAL: "Пробный период",
  ACTIVE: "Активна",
  GRACE: "Льготный период",
  SUSPENDED: "Приостановлена",
};

export const BILLING_PLAN_LABELS: Record<BillingPlan, string> = {
  MONTH: "Месяц",
  QUARTER: "Квартал",
  YEAR: "Год",
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  PENDING: "Ожидает оплаты",
  PAID: "Оплачен",
  CANCELLED: "Отменён",
  REFUNDED: "Возвращён",
};

/** Роли, доступные для самостоятельной регистрации (SPEC §3). */
export const SELF_REGISTRATION_ROLES = ["CLIENT", "AGENT", "PARTNER"] as const;
export type SelfRegistrationRole = (typeof SELF_REGISTRATION_ROLES)[number];

export const SELF_REGISTRATION_ROLE_DESCRIPTIONS: Record<SelfRegistrationRole, string> = {
  CLIENT: "Владелец ресторана или кафе — управляет своими меню и подпиской.",
  AGENT: "Приводит клиентов и получает комиссию 10% или 15% с подписки.",
  PARTNER: "Приводит клиентов, помогает с меню и получает 30% с подписки.",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  USER_REGISTERED: "Регистрация пользователя",
  USER_LOGIN_SUCCESS: "Успешный вход",
  USER_LOGIN_FAILED: "Неудачная попытка входа",
  USER_LOGOUT: "Выход из аккаунта",
  PASSWORD_RESET_REQUESTED: "Запрошен сброс пароля",
  PASSWORD_RESET_COMPLETED: "Пароль изменён",
  PASSWORD_RESET_EMAIL_FAILED: "Ошибка отправки письма для сброса пароля",
  IMAGE_UPLOADED: "Загружено изображение",
  ORGANIZATION_CREATED: "Создана организация",
  ORGANIZATION_UPDATED: "Изменена организация",
  ORGANIZATION_ARCHIVED: "Архивирована организация",
  VENUE_CREATED: "Создано заведение",
  VENUE_SLUG_CHANGED: "Изменён slug заведения",
  VENUE_SETTINGS_UPDATED: "Изменены настройки заведения",
  VENUE_ALIAS_ADDED: "Добавлен alias заведения",
  VENUE_ARCHIVED: "Архивировано заведение",
  MENU_CATEGORY_CREATED: "Создана категория меню",
  MENU_CATEGORY_UPDATED: "Изменена категория меню",
  MENU_CATEGORY_DELETED: "Архивирована категория меню",
  MENU_CATEGORIES_REORDERED: "Изменён порядок категорий меню",
  MENU_DISH_CREATED: "Создано блюдо",
  MENU_DISH_UPDATED: "Изменено блюдо",
  MENU_DISH_DELETED: "Архивировано блюдо",
  MENU_DISH_STOP_LIST_UPDATED: "Изменён стоп-лист блюда",
  MENU_DISHES_REORDERED: "Изменён порядок блюд",
  MENU_OPTIONS_UPDATED: "Изменены поля карточки блюда",
  SUBSCRIPTION_GRACE_DAYS_CHANGED: "Изменён льготный период заведения",
  STAFF_CREATED: "Создан менеджер платформы",
  STAFF_UPDATED: "Изменены данные менеджера платформы",
  STAFF_DEACTIVATED: "Менеджер платформы отключён",
  STAFF_RESTORED: "Менеджер платформы восстановлен",
  STAFF_PASSWORD_RESET: "Менеджеру платформы задан новый пароль",
  INVOICE_CREATED: "Выставлен счёт",
  INVOICE_MARKED_PAID: "Оплата счёта подтверждена",
  SUBSCRIPTION_PAYMENT_CONFIRMED: "Подписка активирована после оплаты",
  SUBSCRIPTION_MANUALLY_ADJUSTED: "Подписка изменена вручную",
  SUBSCRIPTION_TRIAL_TO_GRACE: "Пробный период перешёл в льготный",
  SUBSCRIPTION_ACTIVE_TO_GRACE: "Подписка перешла в льготный период",
  SUBSCRIPTION_GRACE_TO_SUSPENDED: "Льготный период закончился, доступ приостановлен",
};

const dateTimeFormatter = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "Europe/Moscow",
});

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "long",
  timeZone: "Europe/Moscow",
});

export function formatDateTime(value: Date | string): string {
  return dateTimeFormatter.format(new Date(value));
}

export function formatDate(value: Date | string): string {
  return dateFormatter.format(new Date(value));
}
