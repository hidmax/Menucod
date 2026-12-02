// Стенд для просмотра админки и меню: node scripts/stand.mjs [fresh|resume]
// Адреса и данные для входа выводятся в консоль и пишутся в .stand/stand.json.
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

import { root } from "./lib/runtime.mjs";
import { startStand } from "./lib/stand.mjs";

const mode = process.argv[2] === "resume" ? "resume" : "fresh";
const APP_PORT = Number(process.env.STAND_APP_PORT ?? 3102);
const CONTROL_PORT = Number(process.env.STAND_CONTROL_PORT ?? 3103);
const STORE_PORT = Number(process.env.STAND_STORE_PORT ?? 3104);
const stateDir = path.join(root, ".stand");

await mkdir(stateDir, { recursive: true });
const stand = await startStand({
  dataDir: path.join(stateDir, "pg"),
  fresh: mode === "fresh",
  appPort: APP_PORT,
  storePort: STORE_PORT,
});

const info = {
  appUrl: stand.baseUrl,
  email: stand.login.email,
  password: stand.login.password,
  venues: stand.venues,
};
await writeFile(path.join(stateDir, "stand.json"), JSON.stringify(info, null, 2));

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  control.close();
  await stand.stop();
  process.exit(0);
}

const control = createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/stop") {
    response
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ stopping: true }));
    void shutdown();
    return;
  }
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify({ ready: true, ...info }));
});
control.listen(CONTROL_PORT, "127.0.0.1");
await once(control, "listening");

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => void shutdown());
console.log(
  JSON.stringify({ stage: "ready", mode, ...info, control: `http://127.0.0.1:${CONTROL_PORT}` }),
);
