import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Вход — DigitalMenu",
};

export const instant = false;

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const reset = params.reset === "1";
  const registered = params.registered === "1";

  return (
    <AuthShell
      title="Вход"
      subtitle={
        reset
          ? "Пароль изменён. Войдите с новым паролем."
          : registered
            ? "Аккаунт создан. Войдите, чтобы продолжить."
            : "Войдите, чтобы управлять меню, заведениями и выплатами."
      }
      footer={
        <>
          Нет аккаунта?{" "}
          <Link
            href="/register"
            className="inline-flex min-h-10 items-center font-medium text-primary hover:text-primary-hover hover:underline"
          >
            Зарегистрироваться
          </Link>
        </>
      }
    >
      <LoginForm next={next} />
    </AuthShell>
  );
}
