import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";

import { SiteHeader } from "@/components/site-header";

import "./globals.css";

export const metadata: Metadata = {
  title: "DigitalMenu — платформа QR-меню",
  description: "B2B SaaS для электронных QR-меню ресторанов",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <Suspense fallback={null}>
          <SiteHeader />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
