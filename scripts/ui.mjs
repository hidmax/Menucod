// Проверки вёрстки админки и меню в браузере на тестовом стенде: node scripts/ui.mjs
// Скриншоты складываются в test-results/ui.
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";

import { root } from "./lib/runtime.mjs";
import { startStand } from "./lib/stand.mjs";

const files = (await readdir(path.join(root, "tests/ui")))
  .filter((name) => name.endsWith(".ui.mjs"))
  .sort()
  .map((name) => path.join("tests/ui", name));
const shots = path.join(root, "test-results", "ui");
await mkdir(shots, { recursive: true });

const stand = await startStand({ fresh: true });
let exitCode = 1;
try {
  const venue = stand.venues[0];
  const tests = spawn(process.execPath, ["--test", "--test-concurrency=1", ...files], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      UI_BASE_URL: stand.baseUrl,
      UI_EMAIL: stand.login.email,
      UI_PASSWORD: stand.login.password,
      UI_VENUE_ID: venue.id,
      UI_VENUE_SLUG: venue.slug,
      UI_SHOTS_DIR: shots,
    },
  });
  [exitCode] = await once(tests, "exit");
} catch (error) {
  console.error(error);
} finally {
  await stand.stop();
}
process.exit(exitCode ?? 1);
