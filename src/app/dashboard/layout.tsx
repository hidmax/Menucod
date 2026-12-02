import { QrCode } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { connection } from "next/server";

import { SessionExpired } from "@/components/access-state";
import { QuickMenu } from "@/components/dashboard/quick-menu";
import { UserMenu } from "@/components/dashboard/user-menu";
import { VenueBar } from "@/components/dashboard/venue-bar";
import { getAppUrl } from "@/lib/app-url";
import { getCurrentUser } from "@/lib/auth/guards";
import { navGroupsFor, ROLE_HINTS } from "@/lib/dashboard/nav";
import { listAccessibleVenues } from "@/lib/venues/access";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return <SessionExpired />;

  const { venues, pagination } = await listAccessibleVenues(user);
  const venueOptions = venues.map(({ id, name, slug }) => ({ id, name, slug }));
  const groups = navGroupsFor(user.globalRole);
  const venueKeys = groups.find((group) => group.venueScoped)?.keys ?? [];
  const appUrl = getAppUrl();

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line">
        {/* Размытие вынесено в отдельный слой: backdrop-filter на шапке сделал бы её containing block для выезжающей панели. */}
        <div aria-hidden="true" className="absolute inset-0 bg-surface/90 backdrop-blur" />
        <div className="relative mx-auto flex w-full max-w-[1680px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 lg:h-16 lg:flex-nowrap lg:px-6 lg:py-0">
          <Suspense fallback={null}>
            <QuickMenu
              groups={groups}
              venues={venueOptions}
              pageCount={pagination.pages}
              appUrl={appUrl}
              roleHint={ROLE_HINTS[user.globalRole]}
            />
          </Suspense>
          <Link href="/dashboard" className="flex shrink-0 items-center gap-2.5">
            <span className="inline-flex size-9 items-center justify-center rounded-xl bg-primary text-white">
              <QrCode aria-hidden="true" className="size-5" strokeWidth={1.8} />
            </span>
            <span className="text-base font-semibold tracking-tight text-fg">DigitalMenu</span>
          </Link>
          <Suspense fallback={null}>
            <VenueBar venues={venueOptions} venueKeys={venueKeys} appUrl={appUrl} />
          </Suspense>
          <div className="ml-auto">
            <UserMenu user={user} />
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1680px] min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-8">
        {children}
      </div>
    </div>
  );
}
