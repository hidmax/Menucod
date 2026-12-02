import { Prisma } from "@prisma/client";

import { authErrorResponse, requireAuth } from "@/lib/auth/guards";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { readJsonBody } from "@/lib/security/json-body";
import { requireOrganizationManagement } from "@/lib/venues/access";
import { organizationInputSchema } from "@/lib/venues/validation";

type RouteContext = {
  params: Promise<{ organizationId: string }>;
};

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

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  try {
    const user = await requireAuth();
    const { organizationId } = await context.params;
    const organization = await requireOrganizationManagement(organizationId, user);
    const venues = await prisma.venue.findMany({
      where: { organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        slug: true,
        createdAt: true,
        subscription: {
          select: {
            status: true,
            trialEndsAt: true,
            currentPeriodEnd: true,
            graceEndsAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return Response.json(
      { data: { ...organization, venues } },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return authErrorResponse(error) ?? jsonError("Не удалось загрузить организацию.", 500);
  }
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const user = await requireAuth();
    const { organizationId } = await context.params;
    await requireOrganizationManagement(organizationId, user);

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

    const updated = await prisma.$transaction(async (tx) => {
      const organization = await tx.organization.update({
        where: { id: organizationId },
        data: { name: parsed.data.name, inn: parsed.data.inn },
        select: { id: true, name: true, inn: true },
      });
      await logAudit(
        user.id,
        "ORGANIZATION_UPDATED",
        "Organization",
        organization.id,
        {
          nameChanged: true,
          innChanged: true,
        },
        tx,
      );
      return organization;
    });

    return Response.json({ data: updated }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[organizations] update failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось сохранить организацию.", 500);
  }
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const user = await requireAuth();
    const { organizationId } = await context.params;
    const organization = await requireOrganizationManagement(organizationId, user);
    const activeVenues = await prisma.venue.count({
      where: { organizationId, deletedAt: null },
    });
    if (activeVenues > 0) {
      return jsonError("Сначала архивируйте заведения этой организации.", 409);
    }

    await prisma.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id: organizationId },
        data: { deletedAt: new Date() },
      });
      await logAudit(user.id, "ORGANIZATION_ARCHIVED", "Organization", organization.id, {}, tx);
    });

    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      console.error("[organizations] archive failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось архивировать организацию.", 500);
  }
}
