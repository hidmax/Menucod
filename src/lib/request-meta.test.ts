import assert from "node:assert/strict";
import { test } from "node:test";

import { extractRequestMeta } from "./request-meta";

function withEnv<T>(values: Record<string, string | undefined>, run: () => T): T {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  try {
    return run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("production requires an explicitly trusted client-IP header", () => {
  withEnv({ NODE_ENV: "production", TRUSTED_CLIENT_IP_HEADER: undefined }, () =>
    assert.throws(() => extractRequestMeta(new Headers())),
  );
});

test("X-Forwarded-For uses the proxy-appended last address", () => {
  withEnv({ NODE_ENV: "production", TRUSTED_CLIENT_IP_HEADER: "x-forwarded-for" }, () => {
    const meta = extractRequestMeta(
      new Headers({
        "x-forwarded-for": "198.51.100.7, 203.0.113.12",
        "user-agent": "test-agent",
      }),
    );

    assert.equal(meta.ip, "203.0.113.12");
    assert.equal(meta.userAgent, "test-agent");
  });
});
