import type { SubscriptionStatus } from "@prisma/client";
import type { GlobalRole } from "@prisma/client";
import type { ReactNode } from "react";

import { cx } from "@/lib/cx";
import { GLOBAL_ROLE_LABELS, SUBSCRIPTION_STATUS_LABELS } from "@/lib/labels";

export type BadgeTone = "neutral" | "ok" | "warn" | "danger" | "primary";

const TONES: Record<BadgeTone, string> = {
  neutral: "bg-surface-2 text-muted ring-line-strong",
  ok: "bg-ok-soft text-ok ring-ok/30",
  warn: "bg-warn-soft text-warn ring-warn/35",
  danger: "bg-danger-soft text-danger ring-danger/35",
  primary: "bg-primary-soft text-[#b9b1ff] ring-primary/40",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const SUBSCRIPTION_TONES: Record<SubscriptionStatus, BadgeTone> = {
  TRIAL: "neutral",
  ACTIVE: "ok",
  GRACE: "warn",
  SUSPENDED: "danger",
};

export function SubscriptionBadge({ status }: { status: SubscriptionStatus | null | undefined }) {
  if (!status) return <Badge tone="neutral">Нет подписки</Badge>;
  return <Badge tone={SUBSCRIPTION_TONES[status]}>{SUBSCRIPTION_STATUS_LABELS[status]}</Badge>;
}

export function RoleBadge({ role }: { role: GlobalRole }) {
  return <Badge tone={role === "OWNER" ? "primary" : "neutral"}>{GLOBAL_ROLE_LABELS[role]}</Badge>;
}
