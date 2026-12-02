import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";

import { ChefManage } from "@/components/chef/chef-manage";
import { chefItemSelect } from "@/lib/chef/select";
import type { ChefItemDto } from "@/lib/chef/types";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Управление формой — Форма заполнения меню",
  robots: { index: false, follow: false },
};
export const instant = false;

type PageProps = { params: Promise<{ manageToken: string }> };

export default async function ChefManagePage({ params }: PageProps) {
  await connection();
  const { manageToken } = await params;

  const collection = await prisma.chefCollection.findUnique({
    where: { manageToken },
    select: {
      id: true,
      name: true,
      shareToken: true,
      sourceUrl: true,
      venueId: true,
      convertedAt: true,
      createdAt: true,
      items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: chefItemSelect },
    },
  });

  if (!collection) notFound();

  const items: ChefItemDto[] = collection.items.map((item) => ({
    ...item,
    variants: (item.variants as unknown as ChefItemDto["variants"]) ?? [],
  }));

  return (
    <ChefManage
      manageToken={manageToken}
      collection={{
        id: collection.id,
        name: collection.name,
        shareToken: collection.shareToken,
        sourceUrl: collection.sourceUrl,
        venueId: collection.venueId,
        convertedAt: collection.convertedAt,
        createdAt: collection.createdAt,
        items,
      }}
    />
  );
}
