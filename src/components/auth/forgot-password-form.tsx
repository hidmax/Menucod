"use client";

import { useActionState } from "react";

import { requestPasswordResetAction } from "@/app/actions/auth";
import { Callout } from "@/components/ui/callout";
import { INITIAL_AUTH_STATE } from "@/lib/auth/form-state";

import { FormField, FormMessage, SubmitButton } from "./form-controls";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(
    requestPasswordResetAction,
    INITIAL_AUTH_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <FormField
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.ru"
        required
        errors={state.fieldErrors}
      />
      <SubmitButton pending={pending}>Отправить ссылку</SubmitButton>
      {state.devResetUrl ? (
        <Callout tone="warn" title="SMTP не настроен — ссылка только для разработки:">
          <a
            href={state.devResetUrl}
            className="break-all text-primary underline hover:text-primary-hover"
          >
            {state.devResetUrl}
          </a>
          <p className="mt-2 text-xs">В production ссылка в ответе не показывается.</p>
        </Callout>
      ) : null}
    </form>
  );
}
