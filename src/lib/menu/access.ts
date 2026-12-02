import type { Prisma, PrismaClient } from "@prisma/client";
import { revalidatePath, revalidateTag } from "next/cache";

import type { AuthUser, VenueAccessGrant } from "@/lib/auth/guards";
import { AuthError, requireVenueAccess } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

type MenuDatabase = PrismaClient | Prisma.TransactionClient;

export class MenuMutationBlockedError extends Error {
  readonly status = 423;

  constructor(readonly subscriptionStatus: "GRACE" | "SUSPENDED") {
    super(
      subscriptionStatus === "GRACE"
        ? "Редактирование меню при льготном периоде заблокировано. Оплатите подписку, чтобы продолжить."
        : "Редактирование меню при приостановленной подписке заблокировано.",
    );
    this.name = "MenuMutationBlockedError";
  }
}

export async function requireMenuVenueAccess(
  venueId: string,
  user: AuthUser,
): Promise<VenueAccessGrant> {
  const grant = await requireVenueAccess(venueId, { user });

  // SPEC §3: AGENT can refer clients but does not edit their menus.
  if (user.globalRole === "AGENT") {
    throw new AuthError("FORBIDDEN", "У вашей роли нет доступа к конструктору меню.", 403);
  }

  return grant;
}

export async function assertMenuWritable(
  venueId: string,
  user: Pick<AuthUser, "globalRole">,
  database: MenuDatabase = prisma,
): Promise<void> {
  if (user.globalRole === "OWNER") return;

  const subscription = await database.subscription.findUnique({
    where: { venueId },
    select: { status: true },
  });
  if (subscription?.status === "GRACE" || subscription?.status === "SUSPENDED") {
    throw new MenuMutationBlockedError(subscription.status);
  }
}

export function menuMutationErrorResponse(error: unknown): Response | null {
  if (error instanceof MenuMutationBlockedError) {
    return Response.json(
      {
        error: error.message,
        code: "MENU_EDIT_LOCKED",
        subscriptionStatus: error.subscriptionStatus,
      },
      { status: error.status, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  return null;
}

export function publicMenuCacheTag(slug: string): string {
  return `public-menu:${slug}`;
}

export function revalidatePublicMenu(slug: string): void {
  revalidatePath(`/r/${slug}`);
  // Тег сбрасывает и `use cache`-загрузчики данных страницы (revalidatePath их не трогает).
  revalidateTag(publicMenuCacheTag(slug), "max");
}
