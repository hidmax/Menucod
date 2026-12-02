import { authErrorResponse, requireAuth } from "@/lib/auth/guards";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { readJsonBody } from "@/lib/security/json-body";

import { menuMutationErrorResponse, requireMenuVenueAccess } from "./access";

export { hasTrustedOrigin, readJsonBody };

export async function requireMenuGrant(venueId: string) {
  const user = await requireAuth();
  const grant = await requireMenuVenueAccess(venueId, user);
  return { user, grant };
}

export function menuRouteError(error: unknown, fallback: string): Response {
  return (
    authErrorResponse(error) ??
    menuMutationErrorResponse(error) ??
    Response.json(
      { error: fallback },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    )
  );
}

export function menuJsonError(
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): Response {
  return Response.json(
    { error: message, ...(fieldErrors ? { fieldErrors } : {}) },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export function isOwnedVenueImageKey(
  venueId: string,
  preset: "dish" | "icon",
  key: string,
): boolean {
  const escapedVenueId = venueId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^venues/${escapedVenueId}/${preset}/[0-9a-f-]{36}\\.webp$`).test(key);
}

export function isOwnedDishImageKey(venueId: string, key: string): boolean {
  return isOwnedVenueImageKey(venueId, "dish", key);
}
