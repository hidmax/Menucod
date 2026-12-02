import { once } from "node:events";
import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

/**
 * Локальное S3-совместимое хранилище в памяти для стенда и UI-проверок: принимает PUT/DELETE,
 * отдаёт загруженные файлы по публичному адресу, а чего нет в памяти — берёт из папки фикстур.
 */
export async function startMemoryStore({ port = 0, bucket = "stand-media", fallbackDir } = {}) {
  const objects = new Map();
  const prefix = `/${bucket}/`;

  const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
    const key = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname.slice(1);

    if (request.method === "PUT") {
      const chunks = [];
      request.on("data", (chunk) => chunks.push(chunk));
      request.on("end", () => {
        let body = Buffer.concat(chunks);
        const streaming =
          String(request.headers["content-encoding"] ?? "").includes("aws-chunked") ||
          String(request.headers["x-amz-content-sha256"] ?? "").startsWith("STREAMING");
        if (streaming) body = decodeAwsChunked(body);
        objects.set(key, {
          body,
          type: request.headers["content-type"] ?? "application/octet-stream",
        });
        response.writeHead(200, { ETag: '"stand"' }).end();
      });
      return;
    }
    if (request.method === "DELETE") {
      objects.delete(key);
      response.writeHead(204).end();
      return;
    }

    const stored = objects.get(key);
    if (stored) {
      response.writeHead(200, {
        "content-type": stored.type,
        "content-length": stored.body.length,
        "cache-control": "no-store",
      });
      response.end(request.method === "HEAD" ? undefined : stored.body);
      return;
    }
    const file = fallbackDir ? path.join(fallbackDir, path.basename(pathname)) : null;
    if (!file || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      "content-type": file.endsWith(".png") ? "image/png" : "image/jpeg",
      "cache-control": "no-store",
    });
    if (request.method === "HEAD") response.end();
    else createReadStream(file).pipe(response);
  });

  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const actualPort = server.address().port;
  return {
    server,
    url: `http://127.0.0.1:${actualPort}`,
    publicBase: `http://127.0.0.1:${actualPort}/${bucket}`,
    bucket,
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function decodeAwsChunked(body) {
  const parts = [];
  let index = 0;
  while (index < body.length) {
    const eol = body.indexOf("\r\n", index);
    if (eol < 0) break;
    const size = Number.parseInt(body.subarray(index, eol).toString().split(";")[0], 16);
    if (!size) break;
    parts.push(body.subarray(eol + 2, eol + 2 + size));
    index = eol + 2 + size + 2;
  }
  return Buffer.concat(parts);
}
