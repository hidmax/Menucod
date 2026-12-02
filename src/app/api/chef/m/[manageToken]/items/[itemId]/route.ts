import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ manageToken: string; itemId: string }> };

const noStore = { "Cache-Control": "private, no-store" };

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: noStore });
}

/** Удалить одно фото из формы по ссылке управления. */
export async function DELETE(_request: Request, context: RouteContext): Promise<Response> {
  const { manageToken, itemId } = await context.params;

  try {
    const collection = await prisma.chefCollection.findUnique({
      where: { manageToken },
      select: { id: true },
    });
    if (!collection) return jsonError("Ссылка управления не найдена.", 404);

    const item = await prisma.chefItem.findFirst({
      where: { id: itemId, collectionId: collection.id },
      select: { id: true },
    });
    if (!item) return jsonError("Фото не найдено.", 404);

    await prisma.chefItem.delete({ where: { id: itemId } });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[chef] item delete failed", error);
    return jsonError("Не удалось удалить фото.", 500);
  }
}
