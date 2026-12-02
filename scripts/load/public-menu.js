// Нагрузка на публичное меню стенда. Сравнение «до/после» оптимизации proxy.ts.
// Запуск: k6 run --out json=test-results/load/public-menu.json scripts/load/public-menu.js
// Сценарии: действующий slug (основной поток гостей), несуществующий slug (404),
// устаревший slug (301 через кэш). Доля и длительность настраиваются переменными.
import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://127.0.0.1:3102";
const SLUG = __ENV.SLUG || "test-layout-venue";
const ALIAS = __ENV.ALIAS || "probe-alias";

export const options = {
  scenarios: {
    direct: {
      executor: "constant-vus",
      vus: Number(__ENV.VUS || 40),
      duration: __ENV.DURATION || "30s",
      exec: "direct",
      tags: { path: "direct" },
    },
    missing: {
      executor: "constant-vus",
      vus: Math.ceil(Number(__ENV.VUS || 40) / 10),
      duration: __ENV.DURATION || "30s",
      exec: "missing",
      tags: { path: "missing" },
    },
  },
};

export function direct() {
  const response = http.get(`${BASE}/r/${SLUG}`, { tags: { name: "menu_direct" } });
  check(response, { "direct 200": (r) => r.status === 200 });
}

export function missing() {
  const response = http.get(`${BASE}/r/no-such-venue-${__VU}-${__ITER}`, {
    tags: { name: "menu_missing" },
  });
  check(response, { "missing 404": (r) => r.status === 404 });
}

export function alias() {
  const response = http.get(`${BASE}/r/${ALIAS}`, { tags: { name: "menu_alias_301" } });
  check(response, { "alias 301": (r) => r.status === 301 });
}
