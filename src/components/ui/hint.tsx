"use client";

import { CircleHelp } from "lucide-react";
import { useId, type ReactNode } from "react";

/** Подсказка «?»: открывается наведением, фокусом и касанием, без отдельного окна. */
export function Hint({ children, label = "Подсказка" }: { children: ReactNode; label?: string }) {
  const id = useId();
  return (
    <span className="group relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        className="inline-flex size-5 items-center justify-center rounded-full text-faint transition-colors hover:text-fg focus-visible:text-fg"
      >
        <CircleHelp aria-hidden="true" className="size-4" strokeWidth={1.8} />
      </button>
      <span
        role="tooltip"
        id={id}
        className="pointer-events-none invisible fixed inset-x-4 bottom-4 z-40 rounded-xl border border-line-strong bg-raised p-3 text-xs leading-5 font-normal text-fg opacity-0 shadow-xl transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-2 sm:w-64 sm:max-w-[calc(100vw-3rem)]"
      >
        {children}
      </span>
    </span>
  );
}
