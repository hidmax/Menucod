import type { NextConfig } from "next";

function getS3RemotePatterns(): NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> {
  const raw = process.env.S3_PUBLIC_BASE_URL?.trim();
  if (!raw) return [];

  try {
    const url = new URL(raw);
    const basePath = url.pathname.replace(/\/+$/, "");

    return [
      {
        protocol: url.protocol === "http:" ? "http" : "https",
        hostname: url.hostname,
        pathname: `${basePath}/**`,
      },
    ];
  } catch {
    return [];
  }
}

const STATIC_SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Браузеры применяют HSTS только по HTTPS; на http-стендах он просто игнорируется.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/reset-password",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
        ],
      },
      {
        // Общие заголовки для всех страниц. CSP задаётся в proxy.ts: ему нужен
        // актуальный адрес S3-хранилища из окружения времени выполнения.
        source: "/:path*",
        headers: STATIC_SECURITY_HEADERS,
      },
    ];
  },
  images: {
    remotePatterns: getS3RemotePatterns(),
  },
  // Keep the native and WASM image decoders out of the bundle.
  serverExternalPackages: ["sharp", "libheif-js"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
