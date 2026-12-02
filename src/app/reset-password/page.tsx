import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { LinkButton } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";

export const metadata: Metadata = {
  title: "Новый пароль — DigitalMenu",
};

export const instant = false;

type ResetPasswordPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  const tokenLooksValid = token.length >= 20 && token.length <= 200;

  return (
    <AuthShell
      title="Новый пароль"
      subtitle="Придумайте новый пароль. Все активные сессии будут завершены."
      footer={
        <Link
          href="/login"
          className="inline-flex min-h-10 items-center font-medium text-primary hover:text-primary-hover hover:underline"
        >
          Вернуться ко входу
        </Link>
      }
    >
      {tokenLooksValid ? (
        <ResetPasswordForm token={token} />
      ) : (
        <div className="flex flex-col gap-4">
          <Callout
            tone="danger"
            title="Ссылка для сброса пароля недействительна или устарела. Запросите новую."
          />
          <LinkButton href="/forgot-password" variant="primary" size="lg" block>
            Запросить новую ссылку
          </LinkButton>
        </div>
      )}
    </AuthShell>
  );
}
