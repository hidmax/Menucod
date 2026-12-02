"use client";

import { useEffect, useState } from "react";

import type { VenueOption } from "@/lib/dashboard/venue-route";

/** Заведение из уже загруженного списка или, если его там нет, из /api/dashboard/venues?venueId=. */
export function useVenueById(
  known: VenueOption[],
  venueId: string,
): { venue: VenueOption | null; failed: boolean } {
  const inList = known.find((item) => item.id === venueId);
  const [fetched, setFetched] = useState<VenueOption | null>(null);
  const [failedId, setFailedId] = useState("");
  const needsFetch = Boolean(venueId) && !inList;

  useEffect(() => {
    if (!needsFetch) return;
    const controller = new AbortController();
    void fetch(`/api/dashboard/venues?venueId=${encodeURIComponent(venueId)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Venue request failed");
        const { data } = await response.json();
        setFetched({ id: data.id, name: data.name, slug: data.slug });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedId(venueId);
      });
    return () => controller.abort();
  }, [needsFetch, venueId]);

  const venue = inList ?? (fetched?.id === venueId ? fetched : null);
  return { venue, failed: needsFetch && !venue && failedId === venueId };
}
