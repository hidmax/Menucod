import { HeadBucketCommand, ListBucketsCommand } from "@aws-sdk/client-s3";
import net from "node:net";
import { connection } from "next/server";

import { prisma } from "@/lib/prisma";
import { getS3Client, isS3Configured } from "@/lib/s3";

const HEADERS = { "Cache-Control": "no-store" };

const CHECK_TIMEOUT_MS = 5_000;

type Health = "up" | "down" | "unconfigured";

async function checkStorage(): Promise<Health> {
  if (!isS3Configured()) return "unconfigured";
  const abortSignal = AbortSignal.timeout(CHECK_TIMEOUT_MS);
  const client = getS3Client();
  try {
    await client.send(new HeadBucketCommand({ Bucket: process.env.S3_BUCKET }), { abortSignal });
    return "up";
  } catch {
    // Selectel S3 не отвечает на HEAD запроса бакета (UnknownError) —
    // откатываемся на проверку доступности API и учётных данных.
    try {
      await client.send(new ListBucketsCommand({}), { abortSignal });
      return "up";
    } catch {
      return "down";
    }
  }
}

async function checkSmtp(): Promise<Health> {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return "unconfigured";
  const port = Number(process.env.SMTP_PORT ?? 465);
  try {
    await new Promise<void>((resolve, reject) => {
      const socket = net.connect({ host, port });
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error("SMTP connect timeout"));
      }, CHECK_TIMEOUT_MS);
      socket.once("connect", () => {
        clearTimeout(timer);
        socket.destroy();
        resolve();
      });
      socket.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    return "up";
  } catch {
    return "down";
  }
}

/**
 * Проверка живости для балансировщика и мониторинга.
 * Без параметров — быстрая проверка процесса и базы. `?deep=1` дополнительно
 * проверяет S3-хранилище и SMTP (для readiness-проверок, с таймаутом 5 секунд).
 */
export async function GET(request: Request): Promise<Response> {
  await connection();
  const deep = new URL(request.url).searchParams.get("deep") === "1";

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    return Response.json(
      { status: "degraded", database: "down" },
      { status: 503, headers: HEADERS },
    );
  }

  if (!deep) {
    return Response.json({ status: "ok", database: "up" }, { headers: HEADERS });
  }

  const [storage, smtp] = await Promise.all([checkStorage(), checkSmtp()]);
  const ok = storage !== "down" && smtp !== "down";
  return Response.json(
    { status: ok ? "ok" : "degraded", database: "up", storage, smtp },
    { status: ok ? 200 : 503, headers: HEADERS },
  );
}
