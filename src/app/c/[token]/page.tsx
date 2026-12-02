import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";

import { ChefCaption } from "@/components/chef/chef-caption";
import { chefItemSelect } from "@/lib/chef/select";
import type { ChefItemDto } from "@/lib/chef/types";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Форма заполнения меню",
  robots: { index: false, follow: false },
};
export const instant = false;

type PageProps = { params: Promise<{ token: string }> };

export default async function ChefPublicPage({ params }: PageProps) {
  await connection();
  const { token } = await params;

  const collection = await prisma.chefCollection.findUnique({
    where: { shareToken: token },
    select: {
      name: true,
      convertedAt: true,
      items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: chefItemSelect },
    },
  });

  if (!collection) notFound();

  const items: ChefItemDto[] = collection.items.map((item) => ({
    ...item,
    variants: (item.variants as unknown as ChefItemDto["variants"]) ?? [],
  }));

  return (
    <ChefCaption
      name={collection.name}
      token={token}
      items={items}
      converted={Boolean(collection.convertedAt)}
    />
  );
}
