import { chefItemSelect } from "@/lib/chef/select";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { hasTrustedOrigin } from "@/lib/security/origin";

type RouteContext = { params: Promise<{ manageToken: string }> };

const noStore = { "Cache-Control": "private, no-store" };

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: noStore });
}

/** Просмотр формы владельцем по ссылке управления /chef/m/[manageToken]. Без входа. */
export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  const { manageToken } = await context.params;

  try {
    const collection = await prisma.chefCollection.findUnique({
      where: { manageToken },
      select: {
        id: true,
        name: true,
        sourceUrl: true,
        venueId: true,
        convertedAt: true,
        createdAt: true,
        items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: chefItemSelect },
      },
    });

    if (!collection) return jsonError("Ссылка управления не найдена.", 404);

    return Response.json({ data: collection }, { headers: noStore });
  } catch (error) {
    console.error("[chef] manage load failed", error);
    return jsonError("Не удалось загрузить форму.", 500);
  }
}

/** Удалить форму по ссылке управления. */
export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  const { manageToken } = await context.params;

  if (!hasTrustedOrigin(request)) {
    return jsonError("Недоверенный источник запроса.", 403);
  }

  const deleteLimit = await checkRateLimit(`chef:delete:${manageToken}`, 10, 60 * 60 * 1000);
  if (!deleteLimit.allowed) {
    return Response.json(
      { error: "Слишком много запросов. Подождите немного." },
      {
        status: 429,
        headers: { ...noStore, "Retry-After": String(deleteLimit.retryAfterSeconds) },
      },
    );
  }

  try {
    const collection = await prisma.chefCollection.findUnique({
      where: { manageToken },
      select: { id: true },
    });
    if (!collection) return jsonError("Ссылка управления не найдена.", 404);

    await prisma.chefCollection.delete({ where: { id: collection.id } });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[chef] manage delete failed", error);
    return jsonError("Не удалось удалить форму.", 500);
  }
}
