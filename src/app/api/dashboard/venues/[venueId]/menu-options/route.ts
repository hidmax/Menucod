import { logAudit } from "@/lib/audit";
import { assertMenuWritable, revalidatePublicMenu } from "@/lib/menu/access";
import {
  hasTrustedOrigin,
  menuJsonError,
  menuRouteError,
  readJsonBody,
  requireMenuGrant,
} from "@/lib/menu/http";
import { menuOptionsSchema } from "@/lib/menu/options";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ venueId: string }> };

/** Включает или отключает необязательные поля карточки блюда для всего заведения. */
export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    const body = await readJsonBody(request);
    if (!body.ok) return menuJsonError(body.error, body.status);
    const parsed = menuOptionsSchema.safeParse(body.value);
    if (!parsed.success) {
      return menuJsonError("Проверьте настройки полей меню.", 400);
    }

    await prisma.$transaction(async (tx) => {
      await assertMenuWritable(venueId, user, tx);
      await tx.venue.update({ where: { id: venueId }, data: { menuOptionsJson: parsed.data } });
      await logAudit(user.id, "MENU_OPTIONS_UPDATED", "Venue", venueId, parsed.data, tx);
    });

    revalidatePublicMenu(grant.venue.slug);
    return Response.json(
      { data: parsed.data },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return menuRouteError(error, "Не удалось сохранить настройки полей меню.");
  }
}
