import { Prisma } from "@prisma/client";

import { authErrorResponse, requireAuth } from "@/lib/auth/guards";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { readJsonBody } from "@/lib/security/json-body";
import { organizationInputSchema } from "@/lib/venues/validation";

function jsonError(
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): Response {
  return Response.json(
    { error: message, ...(fieldErrors ? { fieldErrors } : {}) },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function GET(): Promise<Response> {
  try {
    const user = await requireAuth();
    if (user.globalRole !== "OWNER" && user.globalRole !== "CLIENT") {
      return jsonError("Нет доступа к организациям.", 403);
    }
    const organizations = await prisma.organization.findMany({
      where: {
        deletedAt: null,
        ...(user.globalRole === "OWNER" ? {} : { ownerUserId: user.id }),
      },
      select: {
        id: true,
        name: true,
        inn: true,
        ownerUserId: true,
        createdAt: true,
        _count: { select: { venues: { where: { deletedAt: null } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    return Response.json(
      { data: organizations },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return authErrorResponse(error) ?? jsonError("Не удалось загрузить организации.", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const user = await requireAuth();
    if (user.globalRole !== "CLIENT" && user.globalRole !== "OWNER") {
      return jsonError("Создавать организации может клиент или владелец платформы.", 403);
    }

    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);
    const parsed = organizationInputSchema.safeParse(body.value);
    if (!parsed.success) {
      return jsonError(
        "Проверьте данные организации.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }

    const organization = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: parsed.data.name,
          inn: parsed.data.inn,
          ownerUserId: user.id,
        },
        select: { id: true, name: true, inn: true, createdAt: true },
      });
      await logAudit(
        user.id,
        "ORGANIZATION_CREATED",
        "Organization",
        created.id,
        {
          name: created.name,
          hasInn: Boolean(created.inn),
        },
        tx,
      );
      return created;
    });

    return Response.json(
      { data: organization },
      { status: 201, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[organizations] create failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось создать организацию.", 500);
  }
}
