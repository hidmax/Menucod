import { Prisma } from "@prisma/client";

import { authErrorResponse } from "@/lib/auth/guards";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { readJsonBody } from "@/lib/security/json-body";

export { hasTrustedOrigin, readJsonBody };

export class BillingRouteError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = "BillingRouteError";
  }
}

export function billingJsonError(
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): Response {
  return Response.json(
    { error: message, ...(fieldErrors ? { fieldErrors } : {}) },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export function billingRouteError(error: unknown, fallback: string): Response {
  if (error instanceof BillingRouteError) {
    return billingJsonError(error.message, error.status);
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
    return billingJsonError("Данные изменились параллельно. Повторите действие.", 409);
  }
  return authErrorResponse(error) ?? billingJsonError(fallback, 500);
}
