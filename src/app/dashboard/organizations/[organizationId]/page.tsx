import type { Metadata } from "next";
import { Plus, Store } from "lucide-react";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { OrganizationForm } from "@/components/dashboard/organization-form";
import { SubscriptionBadge } from "@/components/ui/badge";
import { buttonClass, LinkButton } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser, isAuthError } from "@/lib/auth/guards";
import { requireOrganizationManagement } from "@/lib/venues/access";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

export const metadata: Metadata = { title: "Настройки организации — DigitalMenu" };
export const instant = false;

type OrganizationPageProps = {
  params: Promise<{ organizationId: string }>;
};

export default async function OrganizationPage({ params }: OrganizationPageProps) {
  const user = await getCurrentUser();
  if (!user) return <SessionExpired />;
  const { organizationId } = await params;

  let organization;
  try {
    organization = await requireOrganizationManagement(organizationId, user);
  } catch (error) {
    if (isAuthError(error)) {
      return <AccessDenied message="Организация не найдена или у вас нет прав на её изменение." />;
    }
    throw error;
  }

  const venues = await prisma.venue.findMany({
    where: { organizationId, deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      subscription: { select: { status: true, trialEndsAt: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <main className="flex w-full max-w-4xl flex-col gap-6">
      <PageHeader
        back={{ href: "/dashboard/organizations", label: "Организации" }}
        title={organization.name}
        description="Данные организации и связанные заведения."
      />

      <Card>
        <CardHeader
          title="Реквизиты"
          description="Название и ИНН организации. Архивировать можно организацию без активных заведений."
        />
        <OrganizationForm
          organizationId={organization.id}
          initialName={organization.name}
          initialInn={organization.inn}
        />
      </Card>

      <Card>
        <CardHeader
          title="Заведения"
          description="У каждого заведения собственный адрес меню и подписка."
          actions={
            <LinkButton
              href={`/dashboard/venues/new?organizationId=${encodeURIComponent(organization.id)}`}
              variant="primary"
            >
              <Plus aria-hidden="true" className="size-4" />
              Добавить заведение
            </LinkButton>
          }
        />
        {venues.length === 0 ? (
          <EmptyState
            icon={<Store aria-hidden="true" className="size-8" strokeWidth={1.5} />}
            title="В этой организации пока нет заведений"
          >
            Добавьте заведение — для него автоматически запустится пробный период на 7 дней.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {venues.map((venue) => (
              <li
                key={venue.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-medium [overflow-wrap:anywhere] text-fg">{venue.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted">
                    <code>/r/{venue.slug}</code>
                    <SubscriptionBadge status={venue.subscription?.status} />
                  </p>
                </div>
                <Link
                  href={`/dashboard/venues/${venue.id}/settings`}
                  className={buttonClass({ variant: "secondary" })}
                >
                  Настройки
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
