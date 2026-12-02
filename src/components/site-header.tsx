"use client";

import { QrCode } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { buttonClass } from "@/components/ui/button";

export function SiteHeader() {
  const pathname = usePathname();
  if (
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname.startsWith("/r/") ||
    pathname === "/chef" ||
    pathname.startsWith("/chef/") ||
    pathname.startsWith("/c/")
  ) {
    return null;
  }

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-4 py-3 sm:px-6">
        <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2.5">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-primary text-white">
            <QrCode aria-hidden="true" className="size-5" strokeWidth={1.8} />
          </span>
          <span className="sr-only text-base font-semibold tracking-tight text-fg sm:not-sr-only">
            DigitalMenu
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link href="/dashboard" className={buttonClass({ variant: "ghost" })}>
            Кабинет
          </Link>
          <Link href="/login" className={buttonClass({ variant: "ghost" })}>
            Войти
          </Link>
          <Link href="/register" className={buttonClass({ variant: "primary" })}>
            Регистрация
          </Link>
        </nav>
      </div>
    </header>
  );
}
