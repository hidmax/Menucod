import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { SELF_REGISTRATION_ROLES, type SelfRegistrationRole } from "@/lib/labels";

export const metadata: Metadata = {
  title: "Регистрация — DigitalMenu",
};

export const instant = false;

type RegisterPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function pickRole(value: string | string[] | undefined): SelfRegistrationRole {
  if (
    typeof value === "string" &&
    SELF_REGISTRATION_ROLES.includes(value as SelfRegistrationRole)
  ) {
    return value as SelfRegistrationRole;
  }
  return "CLIENT";
}

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = await searchParams;
  const role = pickRole(params.role);
  const ref = typeof params.ref === "string" ? params.ref.slice(0, 64) : undefined;

  return (
    <AuthShell
      title="Регистрация"
      subtitle="Создайте аккаунт клиента, агента или партнёра. Согласие на обработку персональных данных обязательно (152-ФЗ)."
      wide
      footer={
        <>
          Уже есть аккаунт?{" "}
          <Link
            href="/login"
            className="inline-flex min-h-10 items-center font-medium text-primary hover:text-primary-hover hover:underline"
          >
            Войти
          </Link>
        </>
      }
    >
      <RegisterForm defaultRole={role} defaultRef={ref} />
    </AuthShell>
  );
}
