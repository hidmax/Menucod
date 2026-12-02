import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const root = path.resolve(import.meta.dirname, "../..");

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Запускает node-скрипт из корня проекта и ждёт завершения. */
export async function runNode(args, env = process.env) {
  const child = spawn(process.execPath, args, { cwd: root, env, stdio: "inherit" });
  const [code] = await once(child, "exit");
  if (code !== 0) throw new Error(`node ${args.join(" ")} завершился с кодом ${code}`);
}

export function migrate(databaseUrl) {
  return runNode(["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    ...process.env,
    DATABASE_URL: databaseUrl,
  });
}

/**
 * Postgres для проверок. Если задан E2E_DATABASE_URL (например, service-контейнер в CI),
 * используется он. Иначе поднимается embedded-postgres во временной (или указанной) папке.
 */
export async function startPostgres({ dataDir, fresh = true } = {}) {
  if (process.env.E2E_DATABASE_URL) {
    return { databaseUrl: process.env.E2E_DATABASE_URL, stop: async () => {} };
  }
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const port = await freePort();
  const user = "review";
  // В постоянной папке (стенд) пароль фиксирован: он записывается в базу при создании.
  const password = dataDir ? "stand-local-only-2026" : randomBytes(12).toString("hex");
  const databaseDir =
    dataDir ?? path.join(os.tmpdir(), `digitalmenu-pg-${randomBytes(6).toString("hex")}`);
  if (fresh)
    await rm(databaseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  await mkdir(path.dirname(databaseDir), { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir,
    user,
    password,
    port,
    initdbFlags: ["--encoding=UTF8"],
    postgresFlags: ["-c", "listen_addresses=127.0.0.1"],
    persistent: Boolean(dataDir),
    onLog: () => {},
  });
  if (fresh) await pg.initialise();
  await pg.start();
  if (fresh) await pg.createDatabase("app");
  return {
    databaseUrl: `postgresql://${user}:${password}@127.0.0.1:${port}/app?schema=public`,
    async stop() {
      await pg.stop().catch((error) => console.error("Остановка Postgres:", error.message));
      if (!dataDir) {
        await rm(databaseDir, {
          recursive: true,
          force: true,
          maxRetries: 6,
          retryDelay: 250,
        }).catch(() => {});
      }
    },
  };
}

export function appEnv({ baseUrl, databaseUrl, extra = {} }) {
  return {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: databaseUrl,
    APP_URL: baseUrl,
    NEXT_PUBLIC_APP_URL: baseUrl,
    AUTH_URL: baseUrl,
    AUTH_SECRET: randomBytes(32).toString("hex"),
    TRUSTED_CLIENT_IP_HEADER: "x-forwarded-for",
    CRON_SECRET: randomBytes(32).toString("hex"),
    ...extra,
  };
}

export function assertBuilt() {
  if (!existsSync(path.join(root, ".next", "BUILD_ID"))) {
    throw new Error("Нет сборки .next. Сначала выполните `npm run build`.");
  }
}

/** Запускает `next start` и ждёт готовности. Возвращает процесс и накопленный stderr. */
export async function startNext({ port, env }) {
  assertBuilt();
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    { cwd: root, env, stdio: ["ignore", "inherit", "pipe"] },
  );
  const state = { child, stderr: "" };
  child.stderr.on("data", (chunk) => {
    state.stderr = (state.stderr + chunk).slice(-16000);
  });
  for (let attempt = 0; attempt < 120; attempt++) {
    if (child.exitCode !== null) throw new Error(`Next завершился до готовности:\n${state.stderr}`);
    const ready = await fetch(`http://127.0.0.1:${port}/privacy`)
      .then((response) => response.ok)
      .catch(() => false);
    if (ready) return state;
    await delay(250);
  }
  throw new Error("Next не стал доступен за 30 секунд");
}

export async function stopNext(state) {
  if (state?.child && state.child.exitCode === null) {
    state.child.kill();
    await once(state.child, "exit").catch(() => {});
  }
}
