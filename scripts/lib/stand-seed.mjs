import { readFileSync } from "node:fs";
import path from "node:path";

import { root } from "./runtime.mjs";

export const STAND_LOGIN = {
  email: "layout-review@test.local",
  password: "Layout-Test-Only-2026!",
};
export const STAND_IMG_DIR = path.join(root, "tests/fixtures/stand/img");
const ICONS = {
  meze: "utensils",
  cold: "fish",
  salads: "salad",
  "hot-app": "cooking-pot",
  soups: "soup",
  mains: "beef",
  pasta: "wheat",
  grill: "flame",
  bakery: "croissant",
  desserts: "cake",
  jam: "cherry",
  sauces: "citrus",
  sides: "carrot",
};
const AL_RULES = [
  [
    "gluten",
    /бриош|хлеб|лаваш|тест|лапш|спагетти|лингвини|феттучине|тальятелле|гренк|пирог|пампуш|панировк|кекс|коржи|хачапури|слоён|уалибах|фыдджын|картофджын|цахараджын/,
  ],
  [
    "milk",
    /сыр|сливк|сливоч|молок|сметан|пармезан|лабне|йогурт|пекорино|буррат|сулугуни|пломбир|мусс/,
  ],
  ["eggs", /яйц|желт|майонез|мусс|фондан|заварн|цезарь|хачапури/],
  ["nuts", /орех|кедров|грецк/],
  ["sesame", /тахини/],
  ["fish", /сельд|судак|рыб/],
  ["crustaceans", /креветк/],
  ["celery", /сельдере/],
  ["soy", /терияки|соев/],
];
const PROFILES = [
  {
    slug: "test-layout-venue",
    name: "Тест меню — светлая тема",
    theme: { backgroundColor: "#F6F0E6", textColor: "#2A211A", accentColor: "#A65F33" },
  },
  {
    slug: "test-layout-venue-dark",
    name: "Тест меню — тёмная тема",
    theme: { backgroundColor: "#14110F", textColor: "#F2EBE2", accentColor: "#C98A5C" },
  },
];

function weightOf(text) {
  const m = /^(\d+)\s*(г|мл|шт)/.exec(text ?? "");
  return m
    ? {
        weightValues: [Number(m[1])],
        weightUnit: m[2] === "г" ? "G" : m[2] === "мл" ? "ML" : "PCS",
      }
    : {};
}
function categoriesFor(menu, assetsBase) {
  const categories = menu.map((category, index) => ({
    name: category.name,
    iconKey: ICONS[category.coin] ?? "utensils",
    sortOrder: (index + 1) * 10,
    dishes: {
      create: category.items.map((item, i) => {
        const hay = `${item.n} ${item.d}`.toLowerCase();
        return {
          name: item.n,
          description: item.d,
          basePriceKopecks: item.p * 100,
          ...weightOf(item.w),
          sortOrder: (i + 1) * 10,
          spiciness: item.t?.includes("spicy") ? 2 : 0,
          allergens: AL_RULES.filter(([, re]) => re.test(hay)).map(([key]) => key),
          imageUrl: item.img ? `${assetsBase}/${item.img}` : null,
        };
      }),
    },
  }));
  categories.push({
    name: "Проверка состояний",
    iconKey: "chef",
    sortOrder: (menu.length + 1) * 10,
    dishes: {
      create: [
        {
          name: "Ассорти на три соуса",
          description: "Проверка граммовки через слэш: 500 / 300 / 200 г.",
          basePriceKopecks: 49000,
          weightValues: [500, 300, 200],
          weightUnit: "G",
          sortOrder: 5,
          spiciness: 0,
          allergens: [],
        },
        {
          name: "Пицца «Тест сетки»",
          description:
            "Тонкое тесто, томаты и сыр. Проверка вариантов размера и длинного описания на экране 360 px.",
          basePriceKopecks: null,
          sortOrder: 10,
          spiciness: 3,
          calories: 640,
          proteins: 21.5,
          fats: 30,
          carbs: 62.3,
          allergens: ["gluten", "milk", "кориандр"],
          imageUrl: `${assetsBase}/wedges.jpg`,
          variants: {
            create: [
              {
                label: "Тонкая, 25 см",
                priceKopecks: 85000,
                weightValues: [300],
                weightUnit: "G",
                sortOrder: 10,
              },
              {
                label: "Пышная, 35 см",
                priceKopecks: 120000,
                weightValues: [550],
                weightUnit: "G",
                sortOrder: 20,
              },
              {
                label: "Семейная, 45 см",
                priceKopecks: 169000,
                weightValues: [900],
                weightUnit: "G",
                sortOrder: 30,
              },
            ],
          },
        },
        {
          name: "Суп дня без цены",
          description: "Стоимость уточняйте перед заказом",
          basePriceKopecks: null,
          sortOrder: 20,
        },
        {
          name: "Лимонад в стоп-листе",
          description: "Не должен показываться гостю",
          basePriceKopecks: 45000,
          inStopList: true,
          sortOrder: 30,
        },
        {
          name: "Очень длинное название блюда для проверки переноса строк в узких карточках",
          description: null,
          basePriceKopecks: 129000,
          sortOrder: 40,
        },
      ],
    },
  });
  return categories;
}

function loadMenu() {
  return JSON.parse(readFileSync(path.join(root, "tests/fixtures/stand/menu.json"), "utf8"));
}

/** Заполняет базу стенда: клиент, организация и два заведения (светлое и тёмное) с меню из фикстур. */
export async function seedStand({ databaseUrl, assetsBase }) {
  const { createRequire } = await import("node:module");
  const requireProject = createRequire(path.join(root, "package.json"));
  const { PrismaClient } = requireProject("@prisma/client");
  const bcrypt = requireProject("bcryptjs");
  const menu = loadMenu();
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    const user = await db.user.create({
      data: {
        email: STAND_LOGIN.email,
        name: "Layout Review Client",
        passwordHash: await bcrypt.hash(STAND_LOGIN.password, 12),
        globalRole: "CLIENT",
        consentAcceptedAt: new Date(),
        consentVersion: "layout-review",
      },
      select: { id: true },
    });
    const organization = await db.organization.create({
      data: { name: "Тестовая организация для вёрстки", ownerUserId: user.id },
      select: { id: true },
    });
    const venues = [];
    for (const profile of PROFILES) {
      venues.push(
        await db.venue.create({
          data: {
            organizationId: organization.id,
            name: profile.name,
            slug: profile.slug,
            themeJson: {
              ...profile.theme,
              fontKey: "cormorant-onest",
              cardDisplay: "compact",
              logoKey: null,
              coverKey: null,
              bannerMode: "image",
              colorMode: "custom",
              customColors: profile.theme,
            },
            menuOptionsJson: { allergens: true, calories: true, nutrition: true },
            contactsJson: {
              about: "Тестовое описание заведения: проверка раздела «О заведении» на стенде.",
              address: "г. Владикавказ, ул. Коцоева, 75",
              phone: "+7 (8672) 64-92-92",
              workingHours: "Ежедневно 07:00 — 00:00",
              wifiSsid: "Test-Guest",
              wifiPassword: "12345678",
              telegram: "",
              vk: "",
              whatsapp: "",
              yandexMaps:
                "https://yandex.ru/maps/?text=%D0%92%D0%BB%D0%B0%D0%B4%D0%B8%D0%BA%D0%B0%D0%B2%D0%BA%D0%B0%D0%B7",
              twoGis: "",
            },
            subscription: {
              create: {
                status: "TRIAL",
                plan: "MONTH",
                trialEndsAt: new Date(Date.now() + 7 * 86400000),
              },
            },
            categories: { create: categoriesFor(menu, assetsBase) },
          },
          select: { id: true, slug: true, name: true },
        }),
      );
    }
    return { venues, userId: user.id, organizationId: organization.id };
  } finally {
    await db.$disconnect();
  }
}

export async function listStandVenues(databaseUrl) {
  const { createRequire } = await import("node:module");
  const requireProject = createRequire(path.join(root, "package.json"));
  const { PrismaClient } = requireProject("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    return await db.venue.findMany({
      where: { deletedAt: null },
      select: { id: true, slug: true, name: true },
      orderBy: { createdAt: "asc" },
    });
  } finally {
    await db.$disconnect();
  }
}
