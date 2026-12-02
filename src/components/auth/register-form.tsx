"use client";

import Link from "next/link";
import { useActionState } from "react";

import { registerAction } from "@/app/actions/auth";
import { INITIAL_AUTH_STATE } from "@/lib/auth/form-state";
import {
  GLOBAL_ROLE_LABELS,
  SELF_REGISTRATION_ROLE_DESCRIPTIONS,
  SELF_REGISTRATION_ROLES,
} from "@/lib/labels";
import { PRIVACY_POLICY_PATH } from "@/lib/privacy";

import { FormField, FormMessage, SubmitButton } from "./form-controls";

export function RegisterForm({
  defaultRole,
  defaultRef,
}: {
  defaultRole: string;
  defaultRef?: string;
}) {
  const [state, formAction, pending] = useActionState(registerAction, INITIAL_AUTH_STATE);
  const roleError = state.fieldErrors?.role?.[0];
  const consentError = state.fieldErrors?.consent?.[0];

  return (
    <form action={formAction} className="flex flex-col gap-5" noValidate>
      <FormMessage status={state.status} message={state.message} />

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-fg">Кто вы</legend>
        <div className="flex flex-col gap-2">
          {SELF_REGISTRATION_ROLES.map((role) => (
            <label key={role} className="group/role relative block cursor-pointer">
              <input
                type="radio"
                name="role"
                value={role}
                defaultChecked={role === defaultRole}
                className="peer sr-only"
              />
              <span className="flex min-h-14 items-start gap-3 rounded-xl border border-line-strong bg-surface-2 p-3 transition-colors group-has-checked/role:border-primary group-has-checked/role:bg-primary-soft peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-hover hover:border-faint">
                <span
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 rounded-full border border-faint transition-colors group-has-checked/role:border-primary group-has-checked/role:bg-primary group-has-checked/role:shadow-[inset_0_0_0_3px_var(--surface-2)]"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-semibold text-fg">{GLOBAL_ROLE_LABELS[role]}</span>
                  <span className="text-xs leading-5 text-muted">
                    {SELF_REGISTRATION_ROLE_DESCRIPTIONS[role]}
                  </span>
                </span>
              </span>
            </label>
          ))}
        </div>
        {roleError ? (
          <p role="alert" className="text-xs text-danger">
            {roleError}
          </p>
        ) : null}
        <p className="text-xs leading-5 text-muted">
          Менеджеров платформы создаёт только владелец платформы.
        </p>
      </fieldset>

      <FormField
        name="name"
        label="Имя"
        autoComplete="name"
        placeholder="Иван Петров"
        required
        errors={state.fieldErrors}
      />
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
        autoComplete="new-password"
        required
        hint="Минимум 10 символов, хотя бы одна буква и одна цифра."
        errors={state.fieldErrors}
      />
      <FormField
        name="passwordConfirm"
        label="Пароль ещё раз"
        type="password"
        autoComplete="new-password"
        required
        errors={state.fieldErrors}
      />
      <FormField
        name="ref"
        label="Реферальный код"
        defaultValue={defaultRef}
        hint="Необязательно: если вас пригласил агент или партнёр."
        errors={state.fieldErrors}
      />

      <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-2 p-4">
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-6 text-fg">
          <input
            type="checkbox"
            name="consent"
            value="on"
            required
            className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
          />
          <span className="min-w-0">
            Я согласен на обработку персональных данных в соответствии с{" "}
            <Link
              href={PRIVACY_POLICY_PATH}
              className="text-primary underline hover:text-primary-hover"
            >
              политикой конфиденциальности
            </Link>{" "}
            (152-ФЗ). Без согласия регистрация невозможна.
          </span>
        </label>
        {consentError ? (
          <p role="alert" className="text-xs text-danger">
            {consentError}
          </p>
        ) : null}
      </div>

      <SubmitButton pending={pending}>Создать аккаунт</SubmitButton>
    </form>
  );
}
