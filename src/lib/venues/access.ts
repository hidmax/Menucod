import type { Prisma } from "@prisma/client";
import type { AuthUser } from "@/lib/auth/guards";
import { AuthError, requireVenueAccess } from "@/lib/auth/guards";
import { paginationWindow } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";

export function visibleVenueWhere(user: AuthUser): Prisma.VenueWhereInput {
  return {
    deletedAt: null,
    organization: { deletedAt: null },
    ...(user.globalRole === "OWNER" || user.globalRole === "STAFF_MANAGER"
      ? {}
      : {
          OR: [
            { organization: { ownerUserId: user.id } },
            { access: { some: { userId: user.id } } },
          ],
        }),
  };
}

export function venueSearchWhere(raw: string | undefined): Prisma.VenueWhereInput {
  const q = raw?.trim().slice(0, 120);
  if (!q) return {};
  const terms = [...new Set([q, q.replaceAll("ё", "е").replaceAll("Ё", "Е")])];
  return {
    OR: terms.flatMap((term) => {
      // Prisma's contains uses LIKE; escape wildcards so search is literal.
      const match = { contains: term.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } as const;
      return [{ name: match }, { slug: match }, { organization: { name: match } }];
    }),
  };
}

const venueSelect = {
  id: true,
  name: true,
  slug: true,
  organizationId: true,
  organization: { select: { name: true } },
  subscription: {
    select: {
      status: true,
      plan: true,
      planCode: true,
      trialEndsAt: true,
      currentPeriodEnd: true,
      graceEndsAt: true,
    },
  },
} satisfies Prisma.VenueSelect;

export async function findAccessibleVenue(user: AuthUser, id: string) {
  if (!id || id.length > 64) return null;
  return prisma.venue.findFirst({
    where: { AND: [visibleVenueWhere(user), { id }] },
    select: {
      ...venueSelect,
      access: { where: { userId: user.id }, select: { role: true } },
    },
  });
}

export async function listAccessibleVenues(
  user: AuthUser,
  page = 1,
  search?: string,
  pageSize = 25,
) {
  const where = { AND: [visibleVenueWhere(user), venueSearchWhere(search)] };
  const total = await prisma.venue.count({ where });
  const { skip, take, ...pagination } = paginationWindow(page, total, pageSize);
  const venues = await prisma.venue.findMany({
    where,
    select: {
      ...venueSelect,
      access: { where: { userId: user.id }, select: { role: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip,
    take,
  });
  return { venues, pagination };
}

export async function listManageableOrganizations(user: AuthUser) {
  if (user.globalRole !== "OWNER" && user.globalRole !== "CLIENT") return [];

  return prisma.organization.findMany({
    where: {
      deletedAt: null,
      ...(user.globalRole === "OWNER" ? {} : { ownerUserId: user.id }),
    },
    select: {
      id: true,
      name: true,
      inn: true,
      createdAt: true,
      _count: { select: { venues: { where: { deletedAt: null } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function requireOrganizationManagement(organizationId: string, user: AuthUser) {
  if (user.globalRole !== "OWNER" && user.globalRole !== "CLIENT") {
    throw new AuthError("FORBIDDEN", "Нет доступа к этой организации.", 403);
  }

  const organization = await prisma.organization.findFirst({
    where: {
      id: organizationId,
      deletedAt: null,
      ...(user.globalRole === "OWNER" ? {} : { ownerUserId: user.id }),
    },
    select: { id: true, name: true, inn: true, ownerUserId: true, deletedAt: true },
  });

  if (!organization) {
    throw new AuthError("FORBIDDEN", "Нет доступа к этой организации.", 403);
  }
  return organization;
}

export async function requireVenueSettingsAccess(venueId: string, user: AuthUser) {
  return requireVenueAccess(venueId, {
    user,
    // OWNER is allowed by the guard; venue staff cannot change organization-level settings.
    roles: ["CLIENT_OWNER"],
  });
}
