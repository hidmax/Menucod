import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { authErrorResponse, requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";
import { readJsonBody } from "@/lib/security/json-body";
import { hasTrustedOrigin } from "@/lib/security/origin";
import { staffCreateSchema } from "@/lib/staff/validation";

const noStore = { "Cache-Control": "private, no-store" };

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

export async function GET(): Promise<Response> {
  try {
    await requireRole("OWNER");
    const managers = await prisma.user.findMany({
      where: { globalRole: "STAFF_MANAGER" },
      select: {
        id: true,
        name: true,
        email: true,
        lastLoginAt: true,
        createdAt: true,
        deletedAt: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return Response.json({ data: managers }, { headers: noStore });
  } catch (error) {
    return authErrorResponse(error) ?? jsonError("Не удалось загрузить менеджеров.", 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  try {
    const owner = await requireRole("OWNER");
    const body = await readJsonBody(request);
    if (!body.ok) return jsonError(body.error, body.status);
    const parsed = staffCreateSchema.safeParse(body.value);
    if (!parsed.success) {
      return jsonError(
        "Проверьте данные менеджера.",
        400,
        parsed.error.flatten().fieldErrors as Record<string, string[]>,
      );
    }

    const { name, email, password } = parsed.data;
    const existing = await prisma.user.findFirst({ where: { email }, select: { id: true } });
    if (existing) return jsonError("Пользователь с таким email уже существует.", 409);

    const passwordHash = await bcrypt.hash(password, 12);
    const manager = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name,
          email,
          passwordHash,
          globalRole: "STAFF_MANAGER",
          consentAcceptedAt: null,
        },
        select: {
          id: true,
          name: true,
          email: true,
          lastLoginAt: true,
          createdAt: true,
          deletedAt: true,
        },
      });
      await logAudit(owner.id, "STAFF_CREATED", "User", created.id, { name, email }, tx);
      return created;
    });

    revalidatePath("/dashboard/staff");
    return Response.json({ data: manager }, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return jsonError("Пользователь с таким email уже существует.", 409);
      }
      console.error("[staff] create failed", error);
    }
    return authErrorResponse(error) ?? jsonError("Не удалось создать менеджера.", 500);
  }
}
