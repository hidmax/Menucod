import path from "node:path";

import { startMemoryStore } from "./object-store.mjs";
import { appEnv, freePort, migrate, root, startNext, startPostgres, stopNext } from "./runtime.mjs";
import { listStandVenues, seedStand, STAND_IMG_DIR, STAND_LOGIN } from "./stand-seed.mjs";

/**
 * Поднимает полный стенд: Postgres, хранилище фото, приложение и тестовые данные.
 * fresh — новая база с сидом; иначе база из dataDir используется как есть.
 */
export async function startStand({ dataDir, fresh = true, appPort, storePort } = {}) {
  const resolvedDataDir = dataDir ? path.resolve(dataDir) : undefined;
  const db = await startPostgres({ dataDir: resolvedDataDir, fresh });
  const store = await startMemoryStore({
    port: storePort ?? 0,
    bucket: "stand-media",
    fallbackDir: STAND_IMG_DIR,
  });
  let next;
  try {
    let seeded = null;
    if (fresh) {
      await migrate(db.databaseUrl);
      seeded = await seedStand({ databaseUrl: db.databaseUrl, assetsBase: store.publicBase });
    }
    const port = appPort ?? (await freePort());
    const baseUrl = `http://127.0.0.1:${port}`;
    const env = appEnv({
      baseUrl,
      databaseUrl: db.databaseUrl,
      extra: {
        S3_ENDPOINT: store.url,
        S3_BUCKET: store.bucket,
        S3_PUBLIC_BASE_URL: store.publicBase,
        S3_FORCE_PATH_STYLE: "true",
        S3_ACCESS_KEY_ID: "stand-only",
        S3_SECRET_ACCESS_KEY: "stand-only",
      },
    });
    next = await startNext({ port, env });
    return {
      baseUrl,
      login: STAND_LOGIN,
      venues: seeded?.venues ?? (await listStandVenues(db.databaseUrl)),
      databaseUrl: db.databaseUrl,
      root,
      async stop() {
        await stopNext(next);
        await store.close();
        await db.stop();
      },
    };
  } catch (error) {
    await stopNext(next);
    await store.close();
    await db.stop();
    throw error;
  }
}
