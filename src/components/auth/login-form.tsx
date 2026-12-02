"use client";

import Link from "next/link";
import { useActionState } from "react";

import { loginAction } from "@/app/actions/auth";
import { INITIAL_AUTH_STATE } from "@/lib/auth/form-state";

import { FormField, FormMessage, SubmitButton } from "./form-controls";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(loginAction, INITIAL_AUTH_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormMessage status={state.status} message={state.message} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <FormField
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.ru"
        required
        errors={state.fieldErrors}
      />
      <FormField
        name="password"
        label="Пароль"
        type="password"
        autoComplete="current-password"
        required
        errors={state.fieldErrors}
      />
      <SubmitButton pending={pending}>Войти</SubmitButton>
      <Link
        href="/forgot-password"
        className="inline-flex h-10 items-center justify-center text-sm text-primary hover:text-primary-hover hover:underline"
      >
        Забыли пароль?
      </Link>
    </form>
  );
}
