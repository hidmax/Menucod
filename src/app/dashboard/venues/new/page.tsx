import type { Metadata } from "next";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { VenueCreateForm } from "@/components/dashboard/venue-create-form";
import { Card } from "@/components/ui/card";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/guards";
import { listManageableOrganizations } from "@/lib/venues/access";
import { Building2 } from "lucide-react";

export const metadata: Metadata = { title: "Новое заведение — DigitalMenu" };
export const instant = false;

type NewVenuePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewVenuePage({ searchParams }: NewVenuePageProps) {
  const user = await getCurrentUser();
  if (!user) return <SessionExpired />;
  if (user.globalRole !== "CLIENT" && user.globalRole !== "OWNER") {
    return (
      <AccessDenied message="Создавать заведения может владелец организации или владелец платформы." />
    );
  }

  const organizations = await listManageableOrganizations(user);
  const params = await searchParams;
  const requestedOrganizationId =
    typeof params.organizationId === "string" &&
    organizations.some((organization) => organization.id === params.organizationId)
      ? params.organizationId
      : undefined;

  return (
    <main className="flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        back={{ href: "/dashboard", label: "Обзор" }}
        title="Новое заведение"
        description="Создайте страницу меню и выберите адрес, который попадёт в QR-код."
      />
      {organizations.length === 0 ? (
        <EmptyState
          icon={<Building2 aria-hidden="true" className="size-8" strokeWidth={1.5} />}
          title="Сначала нужна организация"
          action={
            <LinkButton href="/dashboard/organizations/new" variant="primary">
              Создать организацию
            </LinkButton>
          }
        >
          Заведения принадлежат организации. Создайте её, затем вернитесь к этой форме.
        </EmptyState>
      ) : (
        <Card>
          <VenueCreateForm
            organizations={organizations.map(({ id, name }) => ({ id, name }))}
            defaultOrganizationId={requestedOrganizationId}
          />
        </Card>
      )}
    </main>
  );
}
