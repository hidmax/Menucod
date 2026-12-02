import { Prisma } from "@prisma/client";

import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { assertMenuWritable, revalidatePublicMenu } from "@/lib/menu/access";
import { getPublicUrl } from "@/lib/s3";
import {
  hasTrustedOrigin,
  isOwnedVenueImageKey,
  menuJsonError,
  menuRouteError,
  readJsonBody,
  requireMenuGrant,
} from "@/lib/menu/http";
import { categoryCreateSchema } from "@/lib/menu/validation";

type RouteContext = { params: Promise<{ venueId: string }> };

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  try {
    const { venueId } = await context.params;
    await requireMenuGrant(venueId);
    const categories = await prisma.category.findMany({
      where: { venueId, deletedAt: null },
      select: {
        id: true,
        name: true,
        iconKey: true,
        iconImageKey: true,
        iconImageUrl: true,
        sortOrder: true,
        isActive: true,
        _count: { select: { dishes: { where: { deletedAt: null } } } },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return Response.json(
      { data: categories },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return menuRouteError(error, "Не удалось загрузить категории.");
  }
}

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) return menuJsonError("Недоверенный источник запроса.", 403);

  try {
    const { venueId } = await context.params;
    const { user, grant } = await requireMenuGrant(venueId);
    const body = await readJsonBody(request);
    if (!body.ok) return menuJsonError(body.error, body.status);
    const parsed = categoryCreateSchema.safeParse(body.value);
    if (!parsed.success) {
      return menuJsonError("Проверьте данные категории.", 400, parsed.error.flatten().fieldErrors);
    }
    const iconImageKey = parsed.data.iconImageKey;
    if (iconImageKey && !isOwnedVenueImageKey(venueId, "icon", iconImageKey)) {
      return menuJsonError("Выберите иконку, загруженную для этого заведения.", 400);
    }

    const category = await prisma.$transaction(async (tx) => {
      await assertMenuWritable(venueId, user, tx);
      let sortOrder: number;
      if (parsed.data.position === "top") {
        // Сдвигаем все разделы на шаг (10) вниз и занимаем освободившийся нулевой слот.
        await tx.category.updateMany({
          where: { venueId, deletedAt: null },
          data: { sortOrder: { increment: 10 } },
        });
        sortOrder = 0;
      } else {
        const lastCategory = await tx.category.findFirst({
          where: { venueId, deletedAt: null },
          orderBy: { sortOrder: "desc" },
          select: { sortOrder: true },
        });
        sortOrder = (lastCategory?.sortOrder ?? -10) + 10;
      }
      const created = await tx.category.create({
        data: {
          venueId,
          name: parsed.data.name,
          iconKey: iconImageKey ? null : parsed.data.iconKey,
          iconImageKey,
          iconImageUrl: iconImageKey ? getPublicUrl(iconImageKey) : null,
          sortOrder,
        },
        select: {
          id: true,
          name: true,
          iconKey: true,
          iconImageUrl: true,
          sortOrder: true,
          isActive: true,
        },
      });
      await logAudit(
        user.id,
        "MENU_CATEGORY_CREATED",
        "Category",
        created.id,
        { venueId, position: parsed.data.position },
        tx,
      );
      return created;
    });

    revalidatePublicMenu(grant.venue.slug);
    return Response.json({ data: category }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[menu] create category failed", error);
    }
    return menuRouteError(error, "Не удалось создать категорию.");
  }
}
