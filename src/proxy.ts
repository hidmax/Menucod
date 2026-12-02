import { NextResponse, type NextRequest } from "next/server";

/**
 * Dashboard auth remains an optimistic cookie-presence check; full authorization
 * is performed by guards. The public-menu matcher resolves the venue by its direct
 * slug first (one indexed lookup, no slug_history query and no cache on the happy
 * path) and only falls back to the cached slug_history resolver for stale slugs,
 * which returns a true HTTP 301 before rendering starts.
 */
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

const NOT_FOUND_HTML = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Меню не найдено — DigitalMenu</title>
</head>
<body style="margin:0;background:#121114;color:#ece9ef;font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh">
<main style="text-align:center;padding:24px">
<p style="font-size:56px;line-height:1;margin:0 0 16px">404</p>
<h1 style="font-size:20px;margin:0 0 8px">Меню не найдено</h1>
<p style="margin:0;color:#a6a1ad">Проверьте QR-код или адрес ссылки.</p>
</main>
</body>
</html>`;

/**
 * CSP строится в рантайме: адрес S3-хранилища известен только из окружения запуска,
 * а заголовки из next.config «запекаются» на этапе сборки.
 * script-src требует unsafe-inline: Next встраивает bootstrap-скрипты в HTML.
 */
function contentSecurityPolicy(): string {
  const directives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  try {
    const host = new URL(process.env.S3_PUBLIC_BASE_URL ?? "").host;
    if (host) {
      directives[3] += ` ${host}`;
    }
  } catch {
    // S3 не настроен — без его адреса в img-src/connect-src.
  }
  // Превью фото из Яндекс.Диска на страницах формы шефа (/c/[token], /chef).
  directives[3] += " https://*.disk.yandex.ru https://*.yandex.net";
  return directives.join("; ");
}

function withSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("Content-Security-Policy", contentSecurityPolicy());
  return response;
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/r/")) {
    const { prisma } = await import("@/lib/prisma");
    const { resolvePublicProxyRoute } = await import("@/lib/slug-history/resolver");
    const slug = request.nextUrl.pathname.split("/").filter(Boolean).at(-1);
    if (slug) {
      const decision = await resolvePublicProxyRoute(slug, prisma);
      if (decision.kind === "redirect") {
        const redirectUrl = new URL(`/r/${encodeURIComponent(decision.targetSlug)}`, request.url);
        const response = NextResponse.redirect(redirectUrl, 301);
        response.headers.set("Cache-Control", "public, max-age=86400");
        return withSecurityHeaders(response);
      }
      if (decision.kind === "notFound") {
        return withSecurityHeaders(
          new NextResponse(NOT_FOUND_HTML, {
            status: 404,
            headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
          }),
        );
      }
    }
    const response = NextResponse.next();
    response.headers.set("Content-Security-Policy", contentSecurityPolicy());
    return response;
  }

  const hasSessionCookie = SESSION_COOKIES.some((name) => request.cookies.has(name));

  // Редирект на вход нужен только для кабинета; публичные страницы (login, chef, c)
  // просто получают CSP и рендерятся без cookie-проверки.
  const isDashboardPath =
    request.nextUrl.pathname === "/dashboard" || request.nextUrl.pathname.startsWith("/dashboard/");

  if (isDashboardPath && !hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return withSecurityHeaders(NextResponse.redirect(loginUrl));
  }

  const response = NextResponse.next();
  response.headers.set("Content-Security-Policy", contentSecurityPolicy());
  return response;
}

export const config = {
  matcher: [
    "/dashboard",
    "/dashboard/:path*",
    "/r/:slug",
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
    "/privacy",
    "/chef",
    "/chef/:path*",
    "/c/:token",
  ],
};
