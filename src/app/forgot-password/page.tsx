import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Сброс пароля — DigitalMenu",
};

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Забыли пароль?"
      subtitle="Укажите email аккаунта. Если он зарегистрирован, мы отправим ссылку для сброса пароля. Ссылка действует 60 минут."
      footer={
        <Link
          href="/login"
          className="inline-flex min-h-10 items-center font-medium text-primary hover:text-primary-hover hover:underline"
        >
          Вернуться ко входу
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
