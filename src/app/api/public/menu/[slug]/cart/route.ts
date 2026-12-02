import { MAX_CART_LINES } from "@/lib/menu/cart";
import { prisma } from "@/lib/prisma";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ids = new URL(request.url).searchParams.getAll("dish");
  if (
    !slug ||
    slug.length > 128 ||
    ids.length > MAX_CART_LINES ||
    ids.some((id) => !/^[a-z0-9_-]{1,64}$/i.test(id))
  ) {
    return Response.json({ error: "Некорректный список блюд." }, { status: 400, headers });
  }
  if (!ids.length) return Response.json({ dishes: [] }, { headers });
  const dishes = await prisma.dish.findMany({
    where: {
      id: { in: ids },
      deletedAt: null,
      inStopList: false,
      category: {
        deletedAt: null,
        isActive: true,
        venue: {
          slug,
          deletedAt: null,
          organization: { deletedAt: null },
          OR: [
            { subscription: { is: null } },
            { subscription: { is: { status: { not: "SUSPENDED" } } } },
          ],
        },
      },
    },
    select: {
      id: true,
      name: true,
      basePriceKopecks: true,
      variants: { select: { id: true, label: true, priceKopecks: true } },
    },
  });
  return Response.json({ dishes }, { headers });
}
