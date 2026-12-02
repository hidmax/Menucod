import type { Prisma } from "@prisma/client";

export class SlugConflictError extends Error {}

export async function assertSlugAvailable(
  db: Prisma.TransactionClient,
  slug: string,
  exceptVenueId?: string,
): Promise<void> {
  const [venue, alias] = await Promise.all([
    db.venue.findUnique({ where: { slug }, select: { id: true } }),
    db.slugHistory.findUnique({ where: { oldSlug: slug }, select: { venueId: true } }),
  ]);

  if ((venue && venue.id !== exceptVenueId) || (alias && alias.venueId !== exceptVenueId)) {
    throw new SlugConflictError();
  }
}
