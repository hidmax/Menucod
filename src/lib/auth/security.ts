const KNOWN_WEAK_SECRETS = new Set([
  "replace-with-openssl-rand-base64-32",
  "dev-only-auth-secret-change-me",
  "change-me-in-production",
]);

/**
 * Auth.js uses this secret to protect JWT sessions. Fail closed in production
 * rather than silently accepting a copied .env.example value.
 */
export function assertSecureAuthSecret(
  secret = process.env.AUTH_SECRET,
  nodeEnv = process.env.NODE_ENV,
): void {
  if (nodeEnv !== "production") return;

  const value = secret?.trim() ?? "";
  if (
    Buffer.byteLength(value, "utf8") < 32 ||
    KNOWN_WEAK_SECRETS.has(value.toLowerCase()) ||
    /^(replace|change-me|dev-only|your-secret|example-secret)/i.test(value)
  ) {
    throw new Error(
      "Production requires a unique AUTH_SECRET of at least 32 bytes. Generate one with `openssl rand -base64 32`.",
    );
  }
}
