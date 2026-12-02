import { LockKeyhole, ShieldAlert } from "lucide-react";

import { LinkButton } from "@/components/ui/button";

export function SessionExpired() {
  return (
    <main className="mx-auto flex w-full max-w-lg min-w-0 flex-1 flex-col justify-center px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-line bg-surface p-6 text-center sm:p-8">
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <LockKeyhole aria-hidden="true" className="size-6" strokeWidth={1.7} />
        </span>
        <h1 className="text-xl font-semibold text-fg">Сессия истекла</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Войдите заново. Это происходит после сброса пароля или удаления аккаунта.
        </p>
        <LinkButton href="/login" variant="primary" size="lg" className="mt-6">
          Войти
        </LinkButton>
      </div>
    </main>
  );
}

export function AccessDenied({ message }: { message: string }) {
  return (
    <main className="mx-auto flex w-full max-w-lg min-w-0 flex-1 flex-col justify-center px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-warn/40 bg-surface p-6 text-center sm:p-8">
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-warn-soft text-warn">
          <ShieldAlert aria-hidden="true" className="size-6" strokeWidth={1.7} />
        </span>
        <h1 className="text-xl font-semibold text-warn">Недостаточно прав</h1>
        <p className="mt-2 text-sm leading-6 break-words text-muted">{message}</p>
        <LinkButton href="/dashboard" variant="warn" size="lg" className="mt-6">
          В кабинет
        </LinkButton>
      </div>
    </main>
  );
}
