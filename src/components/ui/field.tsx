import type { ComponentProps, ReactNode } from "react";

import { cx } from "@/lib/cx";

import { Hint } from "./hint";

export const inputClass =
  "w-full rounded-xl border border-line-strong bg-surface-2 px-3 text-sm text-fg outline-none transition-colors placeholder:text-faint hover:border-faint focus:border-primary focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger";

export function TextInput({ className, ...props }: ComponentProps<"input">) {
  return <input className={cx(inputClass, "h-10", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cx(inputClass, "h-10 pr-8", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cx(inputClass, "py-2 leading-6", className)} {...props} />;
}

/** Подпись поля с необязательной подсказкой (?), пояснением и текстом ошибки. */
export function Field({
  label,
  hint,
  tip,
  error,
  className,
  children,
}: {
  label: ReactNode;
  /** Короткое пояснение под полем. */
  hint?: ReactNode;
  /** Подсказка во всплывающем окне рядом с подписью. */
  tip?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cx("flex flex-col gap-1.5 text-sm font-medium text-fg", className)}>
      <span className="flex items-center gap-1.5">
        {label}
        {tip ? <Hint>{tip}</Hint> : null}
      </span>
      {children}
      {hint ? <span className="text-xs font-normal text-muted">{hint}</span> : null}
      {error ? (
        <span role="alert" className="text-xs font-normal text-danger">
          {error}
        </span>
      ) : null}
    </label>
  );
}

/** Флажок в виде переключателя. */
export function Switch({
  label,
  description,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label className={cx("flex cursor-pointer items-start gap-3 text-sm", className)}>
      <span className="relative mt-0.5 inline-flex h-5 w-9 shrink-0">
        <input type="checkbox" className="peer sr-only" {...props} />
        <span className="absolute inset-0 rounded-full bg-line-strong transition-colors peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-hover peer-disabled:opacity-50" />
        <span className="absolute top-0.5 left-0.5 size-4 rounded-full bg-white transition-transform peer-checked:translate-x-4" />
      </span>
      <span className="flex flex-col">
        <span className="font-medium text-fg">{label}</span>
        {description ? <span className="text-xs text-muted">{description}</span> : null}
      </span>
    </label>
  );
}

/** Обычный флажок для списков (аллергены и т.п.). */
export function Checkbox({
  label,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label: ReactNode }) {
  return (
    <label
      className={cx("inline-flex cursor-pointer items-center gap-2 text-sm text-fg", className)}
    >
      <input
        type="checkbox"
        className="size-4 rounded border-line-strong bg-surface-2 accent-[var(--primary)]"
        {...props}
      />
      {label}
    </label>
  );
}
