import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field, TextInput } from "@/components/ui/field";
import type { AuthFieldErrors } from "@/lib/auth/form-state";

type FormFieldProps = {
  name: string;
  label: string;
  errors?: AuthFieldErrors;
  hint?: string;
  tip?: string;
} & Omit<ComponentProps<"input">, "name" | "id">;

export function FormField({ name, label, errors, hint, tip, ...inputProps }: FormFieldProps) {
  const error = errors?.[name]?.[0];

  return (
    <Field label={label} hint={hint} tip={tip} error={error}>
      <TextInput
        id={name}
        name={name}
        aria-invalid={error ? true : undefined}
        className="h-11"
        {...inputProps}
      />
    </Field>
  );
}

export function FormMessage({
  status,
  message,
}: {
  status: "idle" | "error" | "success";
  message?: string;
}) {
  if (!message || status === "idle") return null;

  return <Callout tone={status === "error" ? "danger" : "ok"} title={message} />;
}

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <Button type="submit" variant="primary" size="lg" disabled={pending} block>
      {pending ? "Подождите…" : children}
    </Button>
  );
}
