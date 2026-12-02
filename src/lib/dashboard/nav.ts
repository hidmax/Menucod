import type { GlobalRole } from "@prisma/client";

export type NavKey =
  "overview" | "organizations" | "menu" | "settings" | "qr" | "staff" | "billing" | "audit";

export type NavGroup = {
  title: string;
  keys: NavKey[];
  /** Пункты группы работают с выбранным заведением. */
  venueScoped?: boolean;
};

export const NAV_LABELS: Record<NavKey, { label: string; tip: string }> = {
  overview: { label: "Обзор", tip: "Заведения, статусы подписок и быстрые действия" },
  organizations: { label: "Организации", tip: "Юридические лица и их заведения" },
  menu: { label: "Меню", tip: "Разделы, блюда, цены и стоп-лист заведения" },
  settings: { label: "Оформление и контакты", tip: "Баннеры, цвета, контакты и адрес меню" },
  qr: { label: "QR-код", tip: "Скачать QR для печати (PNG и SVG)" },
  staff: { label: "Менеджеры платформы", tip: "Сотрудники с доступом к меню всех заведений" },
  billing: { label: "Биллинг", tip: "Счета, оплаты, сроки подписок и льготный период" },
  audit: { label: "Журнал аудита", tip: "Кто и что менял в системе" },
};

const OVERVIEW: NavGroup = { title: "Главное", keys: ["overview"] };
const CLIENTS: NavGroup = { title: "Клиенты", keys: ["organizations"] };

/** Каждая роль видит только то, что ей разрешено: недоступных пунктов в меню нет. */
export function navGroupsFor(role: GlobalRole): NavGroup[] {
  switch (role) {
    case "OWNER":
      return [
        OVERVIEW,
        CLIENTS,
        { title: "Заведение", keys: ["menu", "settings", "qr"], venueScoped: true },
        { title: "Платформа", keys: ["staff", "billing", "audit"] },
      ];
    case "CLIENT":
      return [
        OVERVIEW,
        CLIENTS,
        { title: "Заведение", keys: ["menu", "settings", "qr"], venueScoped: true },
      ];
    case "STAFF_MANAGER":
    case "PARTNER":
      return [OVERVIEW, { title: "Заведение", keys: ["menu", "qr"], venueScoped: true }];
    case "AGENT":
      return [OVERVIEW, { title: "Заведение", keys: ["qr"], venueScoped: true }];
  }
}

export const ROLE_HINTS: Record<GlobalRole, string> = {
  OWNER:
    "Вы видите все заведения платформы, выставляете счета, управляете менеджерами и смотрите журнал аудита.",
  STAFF_MANAGER:
    "Вы редактируете меню и стоп-лист любого заведения. Оформление, организации и биллинг недоступны.",
  CLIENT:
    "Вы управляете своими организациями, заведениями и меню. Продление подписки выставляет владелец платформы.",
  PARTNER: "Вы помогаете клиентам с меню заведений, к которым вам открыт доступ.",
  AGENT: "Вы приводите клиентов. Видны только заведения, к которым вам открыт доступ.",
};
