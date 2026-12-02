import type { Metadata } from "next";
import Image from "next/image";
import { Download, ExternalLink, Printer } from "lucide-react";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { buttonClass, LinkButton } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { getAppUrl } from "@/lib/app-url";
import { getCurrentUser, isAuthError, requireVenueAccess } from "@/lib/auth/guards";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "QR-код заведения — DigitalMenu" };
export const instant = false;

type QRPageProps = {
  params: Promise<{ venueId: string }>;
};

export default async function VenueQRPage({ params }: QRPageProps) {
  const user = await getCurrentUser();
  if (!user) return <SessionExpired />;
  const { venueId } = await params;

  try {
    await requireVenueAccess(venueId, { user });
  } catch (error) {
    if (isAuthError(error))
      return <AccessDenied message="Заведение не найдено или у вас нет доступа." />;
    throw error;
  }

  const venue = await prisma.venue.findFirst({
    where: { id: venueId, deletedAt: null, organization: { deletedAt: null } },
    select: { id: true, name: true, slug: true },
  });
  if (!venue) return <AccessDenied message="Заведение не найдено." />;

  const publicUrl = `${getAppUrl()}/r/${encodeURIComponent(venue.slug)}`;
  const qrApi = `/api/dashboard/venues/${encodeURIComponent(venue.id)}/qr`;
  const canOpenSettings = user.globalRole === "OWNER" || user.globalRole === "CLIENT";

  return (
    <main className="flex w-full max-w-4xl flex-col gap-6">
      <PageHeader
        eyebrow="QR-код"
        title={venue.name}
        description="Код ведёт на постоянный адрес меню этого заведения."
        actions={
          canOpenSettings ? (
            <LinkButton href={`/dashboard/venues/${venue.id}/settings`} variant="secondary">
              Настройки заведения
            </LinkButton>
          ) : null
        }
      />

      <Card className="grid gap-6 md:grid-cols-[minmax(0,1fr)_300px] md:items-center">
        <div className="flex min-w-0 flex-col gap-5">
          <div>
            <p className="text-sm font-medium text-fg">Публичная ссылка</p>
            <a
              href={publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 inline-flex min-h-10 items-center gap-2 text-sm break-all text-primary hover:underline"
            >
              {publicUrl}
              <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
            </a>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href={`${qrApi}?format=png&download=1`}
              download
              className={buttonClass({ variant: "primary", size: "lg" })}
            >
              <Download aria-hidden="true" className="size-4" />
              Скачать PNG · 1600 px
            </a>
            <a
              href={`${qrApi}?format=svg&download=1`}
              download
              className={buttonClass({ variant: "secondary", size: "lg" })}
            >
              <Download aria-hidden="true" className="size-4" />
              Скачать SVG
            </a>
          </div>
          <Callout tone="info" title="Как печатать">
            <span className="flex items-start gap-2">
              <Printer aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                SVG подходит для типографии и любого размера, PNG — для документов и соцсетей.
                Печатайте код чёрным на светлом фоне размером не меньше 3×3 см. Если вы смените
                адрес меню, старые QR продолжат работать.
              </span>
            </span>
          </Callout>
        </div>

        <div className="mx-auto w-full max-w-[300px] rounded-2xl bg-[#fff] p-4 shadow-lg">
          <div className="relative aspect-square w-full">
            <Image
              src={`${qrApi}?format=png`}
              alt={`QR-код меню ${venue.name}`}
              fill
              unoptimized
              sizes="300px"
            />
          </div>
        </div>
      </Card>
    </main>
  );
}
