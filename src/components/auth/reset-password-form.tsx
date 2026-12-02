"use client";

import { useActionState } from "react";

import { resetPasswordAction } from "@/app/actions/auth";
import { INITIAL_AUTH_STATE } from "@/lib/auth/form-state";

import { FormField, FormMessage, SubmitButton } from "./form-controls";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(resetPasswordAction, INITIAL_AUTH_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <input type="hidden" name="token" value={token} />
      <FormField
        name="password"
        label="Новый пароль"
        type="password"
        autoComplete="new-password"
        required
        hint="Минимум 10 символов, хотя бы одна буква и одна цифра."
        errors={state.fieldErrors}
      />
      <FormField
        name="passwordConfirm"
        label="Новый пароль ещё раз"
        type="password"
        autoComplete="new-password"
        required
        errors={state.fieldErrors}
      />
      <SubmitButton pending={pending}>Сохранить пароль</SubmitButton>
    </form>
  );
}
