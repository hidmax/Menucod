import type { Metadata } from "next";
import { Building2, ChevronRight, Plus } from "lucide-react";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { Badge } from "@/components/ui/badge";
import { buttonClass, LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/guards";
import { listManageableOrganizations } from "@/lib/venues/access";
import Link from "next/link";

export const metadata: Metadata = { title: "Организации — DigitalMenu" };
export const instant = false;

function venuesLabel(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? "заведение"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "заведения"
        : "заведений";
  return `${count} ${word}`;
}

export default async function OrganizationsPage() {
  const user = await getCurrentUser();
  if (!user) return <SessionExpired />;
  if (user.globalRole !== "CLIENT" && user.globalRole !== "OWNER") {
    return <AccessDenied message="Организации доступны их владельцам и владельцу платформы." />;
  }

  const organizations = await listManageableOrganizations(user);

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Управление"
        title="Организации"
        description="Организация — это юридическое лицо или ИП: она объединяет заведения и задаёт их владельца."
        actions={
          <LinkButton href="/dashboard/organizations/new" variant="primary">
            <Plus aria-hidden="true" className="size-4" />
            Новая организация
          </LinkButton>
        }
      />

      {organizations.length === 0 ? (
        <EmptyState
          icon={<Building2 aria-hidden="true" className="size-8" strokeWidth={1.5} />}
          title="Организаций пока нет"
          action={
            <LinkButton href="/dashboard/organizations/new" variant="primary">
              Создать организацию
            </LinkButton>
          }
        >
          Создайте организацию, чтобы добавить к ней заведение.
        </EmptyState>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div
            aria-hidden="true"
            className="hidden grid-cols-[minmax(0,2fr)_10rem_9rem_8rem] gap-4 border-b border-line bg-surface-2 px-5 py-2.5 text-xs font-semibold tracking-wide text-muted uppercase md:grid"
          >
            <span>Организация</span>
            <span>ИНН</span>
            <span>Заведения</span>
            <span />
          </div>
          <ul className="divide-y divide-line">
            {organizations.map((organization) => (
              <li
                key={organization.id}
                className="grid gap-2 px-5 py-4 md:grid-cols-[minmax(0,2fr)_10rem_9rem_8rem] md:items-center md:gap-4"
              >
                <h2 className="min-w-0 font-semibold [overflow-wrap:anywhere] text-fg">
                  {organization.name}
                </h2>
                <p className="text-sm text-muted">
                  {organization.inn ? (
                    <>
                      <span className="md:hidden">ИНН </span>
                      {organization.inn}
                    </>
                  ) : (
                    <span className="text-faint">ИНН не указан</span>
                  )}
                </p>
                <p>
                  <Badge tone={organization._count.venues > 0 ? "neutral" : "warn"}>
                    {venuesLabel(organization._count.venues)}
                  </Badge>
                </p>
                <div className="md:text-right">
                  <Link
                    href={`/dashboard/organizations/${organization.id}`}
                    className={buttonClass({ variant: "secondary", size: "md" })}
                  >
                    Открыть
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
