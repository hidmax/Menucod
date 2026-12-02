import { QrCode } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cx } from "@/lib/cx";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <main className="flex w-full flex-1 flex-col items-center bg-canvas px-4 py-8 sm:px-6 sm:py-12">
      <div className={cx("flex w-full min-w-0 flex-col gap-6", wide ? "max-w-xl" : "max-w-md")}>
        <Link href="/" className="flex items-center justify-center gap-2.5 self-center">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-primary text-white">
            <QrCode aria-hidden="true" className="size-5" strokeWidth={1.8} />
          </span>
          <span className="text-base font-semibold tracking-tight text-fg">DigitalMenu</span>
        </Link>
        <div className="rounded-2xl border border-line bg-surface p-5 sm:p-8">
          <div className="mb-6 flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
            {subtitle ? <p className="text-sm leading-6 text-muted">{subtitle}</p> : null}
          </div>
          {children}
        </div>
        {footer ? <div className="text-center text-sm text-muted">{footer}</div> : null}
      </div>
    </main>
  );
}
