// Сквозные HTTP/браузерные проверки: node scripts/e2e.mjs (нужна сборка `npm run build`).
// Своя база: embedded-postgres, либо E2E_DATABASE_URL (например, service-контейнер в CI).
import { once } from "node:events";
import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";

import { startS3Stub } from "../tests/e2e/support/s3-stub.mjs";
import {
  appEnv,
  assertBuilt,
  freePort,
  migrate,
  root,
  startNext,
  startPostgres,
  stopNext,
} from "./lib/runtime.mjs";

assertBuilt();
const files = (await readdir(path.join(root, "tests/e2e")))
  .filter((name) => name.endsWith(".e2e.mjs"))
  .sort()
  .map((name) => path.join("tests/e2e", name));

const db = await startPostgres();
let stub;
let next;
let exitCode = 1;
try {
  await migrate(db.databaseUrl);
  stub = await startS3Stub();
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = appEnv({
    baseUrl,
    databaseUrl: db.databaseUrl,
    extra: {
      S3_ENDPOINT: stub.url,
      S3_BUCKET: "review-media",
      S3_PUBLIC_BASE_URL: `${stub.url}/review-media`,
      S3_FORCE_PATH_STYLE: "true",
      S3_ACCESS_KEY_ID: "review-only",
      S3_SECRET_ACCESS_KEY: "review-only",
      E2E_S3_STUB_URL: stub.url,
      E2E_BASE_URL: baseUrl,
    },
  });
  next = await startNext({ port, env });
  const tests = spawn(process.execPath, ["--test", ...files], { cwd: root, env, stdio: "inherit" });
  [exitCode] = await once(tests, "exit");
  if (
    exitCode === 0 &&
    next.stderr.includes("crypto.getRandomValues()") &&
    next.stderr.includes("while prerendering")
  ) {
    console.error("Воспроизведена ошибка crypto при пререндере страниц кабинета.");
    exitCode = 1;
  }
} catch (error) {
  console.error(error);
} finally {
  await stopNext(next);
  stub?.server.close();
  await db.stop();
}
process.exit(exitCode ?? 1);
