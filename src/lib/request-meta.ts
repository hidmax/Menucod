import { headers } from "next/headers";

export type RequestMeta = {
  ip: string | null;
  userAgent: string | null;
};

const TRUSTED_CLIENT_IP_HEADERS = new Set([
  "x-forwarded-for",
  "x-real-ip",
  "cf-connecting-ip",
  "x-vercel-forwarded-for",
]);

/**
 * IP и User-Agent нужны для аудита и мягкого rate-limit.
 * В production доверяем только заголовку, указанному в
 * TRUSTED_CLIENT_IP_HEADER. Ingress обязан перезаписывать его или добавлять
 * реальный IP последним в X-Forwarded-For.
 */
export function extractRequestMeta(headers: Headers): RequestMeta {
  const configuredHeader = process.env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();

  if (
    process.env.NODE_ENV === "production" &&
    (!configuredHeader || !TRUSTED_CLIENT_IP_HEADERS.has(configuredHeader))
  ) {
    throw new Error(
      "Set TRUSTED_CLIENT_IP_HEADER to a header overwritten by the trusted ingress proxy.",
    );
  }

  const headerName = configuredHeader ?? "x-forwarded-for";
  const rawIp = headers.get(headerName);
  const ip =
    rawIp
      ?.split(",")
      .map((value) => value.trim())
      .filter(Boolean)
      .at(-1) || null;

  if (process.env.NODE_ENV === "production" && !ip) {
    throw new Error(`Trusted client IP header "${headerName}" is missing from the request.`);
  }

  const userAgent = headers.get("user-agent")?.trim() || null;

  return {
    ip: ip ? ip.slice(0, 64) : null,
    userAgent: userAgent ? userAgent.slice(0, 512) : null,
  };
}

export async function getRequestMeta(): Promise<RequestMeta> {
  return extractRequestMeta(await headers());
}
