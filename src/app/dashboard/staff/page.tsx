import type { Metadata } from "next";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { StaffPanel } from "@/components/dashboard/staff-panel";
import { isAuthError, requireRole } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Менеджеры платформы — DigitalMenu" };
export const instant = false;

export default async function StaffPage() {
  try {
    await requireRole("OWNER");
  } catch (error) {
    if (isAuthError(error)) {
      return error.status === 401 ? (
        <SessionExpired />
      ) : (
        <AccessDenied message="Раздел доступен только владельцу платформы." />
      );
    }
    throw error;
  }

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

  return (
    <main className="flex flex-col gap-6">
      <StaffPanel managers={managers} />
    </main>
  );
}
