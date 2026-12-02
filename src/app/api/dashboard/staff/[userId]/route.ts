import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { authErrorResponse, requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { readJsonBody } from "@/lib/security/json-body";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { staffActionSchema } from "@/lib/staff/validation";

type RouteContext = { params: Promise<{ userId: string }> };

const noStore = { "Cache-Control": "private, no-store" };

const managerSelect = {
  id: true,
  name: true,
  email: true,
  lastLoginAt: true,
  createdAt: true,
  deletedAt: true,
} satisfies Prisma.UserSelect;

function jsonError(
  message: string,
  status: number,
  fieldErrors?: Record<string, string[]>,
): Response {
  return Response.json(
    { error: message, ...(fieldErrors ? { fieldErrors } : {}) },
    { status, headers: noStore },
  );
}

export async function PATCH(request: Request, context: RouteContext): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const owner = await requireRole("OWNER");
    const { userId } = await context.params;
    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);
    const parsed = staffActionSchema.safeParse(body.value);
    if (!parsed.success) {
      return jsonError(
        "Проверьте данные менеджера.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }
    const action = parsed.data;

    const target = await prisma.user.findFirst({
      where: { id: userId, globalRole: "STAFF_MANAGER" },
      select: { id: true, email: true },
    });
    if (!target) return jsonError("Менеджер платформы не найден.", 404);

    if (action.action === "update") {
      const duplicate = await prisma.user.findFirst({
        where: { email: action.email, NOT: { id: target.id } },
        select: { id: true },
      });
      if (duplicate) return jsonError("Пользователь с таким email уже существует.", 409);
    }

    const passwordHash =
      action.action === "resetPassword" ? await bcrypt.hash(action.password, 12) : null;

    const manager = await prisma.$transaction(async (tx) => {
      const now = new Date();
      let updated;
      if (action.action === "update") {
        updated = await tx.user.update({
          where: { id: target.id },
          data: { name: action.name, email: action.email },
          select: managerSelect,
        });
        await logAudit(
          owner.id,
          "STAFF_UPDATED",
          "User",
          target.id,
          { name: action.name, email: action.email, previousEmail: target.email },
          tx,
        );
      } else if (action.action === "resetPassword") {
        updated = await tx.user.update({
          where: { id: target.id },
          data: {
            passwordHash: passwordHash ?? undefined,
            passwordChangedAt: now,
            sessionVersion: { increment: 1 },
          },
          select: managerSelect,
        });
        await logAudit(owner.id, "STAFF_PASSWORD_RESET", "User", target.id, null, tx);
      } else if (action.action === "deactivate") {
        updated = await tx.user.update({
          where: { id: target.id },
          data: { deletedAt: now, sessionVersion: { increment: 1 } },
          select: managerSelect,
        });
        await logAudit(owner.id, "STAFF_DEACTIVATED", "User", target.id, null, tx);
      } else {
        updated = await tx.user.update({
          where: { id: target.id },
          data: { deletedAt: null },
          select: managerSelect,
        });
        await logAudit(owner.id, "STAFF_RESTORED", "User", target.id, null, tx);
      }
      return updated;
    });

    revalidatePath("/dashboard/staff");
    return Response.json({ data: manager }, { headers: noStore });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return jsonError("Пользователь с таким email уже существует.", 409);
      }
      console.error("[staff] update failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось изменить менеджера.", 500);
  }
}
