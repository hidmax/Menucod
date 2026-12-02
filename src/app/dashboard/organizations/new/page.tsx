import type { Metadata } from "next";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { OrganizationForm } from "@/components/dashboard/organization-form";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Новая организация — DigitalMenu" };
export const instant = false;

export default async function NewOrganizationPage() {
  const user = await getCurrentUser();
  if (!user) return <SessionExpired />;
  if (user.globalRole !== "CLIENT" && user.globalRole !== "OWNER") {
    return <AccessDenied message="Создавать организации может клиент или владелец платформы." />;
  }

  return (
    <main className="flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        back={{ href: "/dashboard/organizations", label: "Организации" }}
        title="Новая организация"
        description="После создания вы сможете добавить одно или несколько заведений."
      />
      <Card>
        <OrganizationForm />
      </Card>
    </main>
  );
}
