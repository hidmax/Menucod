import { once } from "node:events";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

// Loopback-only fixture: it stores no real media and deliberately denies selected deletes.
export async function startS3Stub(port = 0) {
  const objects = new Map();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const key = decodeURIComponent(url.pathname.slice(1));
    if (url.pathname === "/fixture") {
      const object = objects.get(url.searchParams.get("key"));
      if (request.method === "POST" && object) object.denyDelete = true;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify(object ?? null));
      return;
    }
    if (request.method === "PUT") {
      await new Promise((resolve, reject) => {
        request.on("end", resolve);
        request.on("error", reject);
        request.resume();
      });
      objects.set(key, { exists: true, deletes: 0, denyDelete: false });
      response.writeHead(200, { ETag: '"fixture"' }).end();
      return;
    }
    if (request.method === "DELETE") {
      const object = objects.get(key);
      if (object) {
        object.deletes++;
        if (object.denyDelete) {
          response
            .writeHead(403, { "Content-Type": "application/xml" })
            .end(
              "<Error><Code>AccessDenied</Code><Message>Fixture denied deletion</Message></Error>",
            );
          return;
        }
        object.exists = false;
      }
      response.writeHead(204).end();
      return;
    }
    response.writeHead(404).end();
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startS3Stub(9001);
  console.log(`Test S3 stub: ${url}`);
}
