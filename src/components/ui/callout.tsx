import { CircleCheck, Info, OctagonAlert, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { cx } from "@/lib/cx";

export type CalloutTone = "info" | "ok" | "warn" | "danger";

const TONES = {
  info: { box: "border-line-strong bg-surface-2 text-fg", icon: "text-muted", Icon: Info },
  ok: { box: "border-ok/30 bg-ok-soft text-fg", icon: "text-ok", Icon: CircleCheck },
  warn: { box: "border-warn/40 bg-warn-soft text-fg", icon: "text-warn", Icon: TriangleAlert },
  danger: {
    box: "border-danger/40 bg-danger-soft text-fg",
    icon: "text-danger",
    Icon: OctagonAlert,
  },
} as const;

/** Сообщение. Ошибки и критичные состояния озвучиваются как alert, остальное — как status. */
export function Callout({
  tone = "info",
  title,
  className,
  children,
}: {
  tone?: CalloutTone;
  title?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const { box, icon, Icon } = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cx("flex gap-3 rounded-xl border px-4 py-3 text-sm", box, className)}
    >
      <Icon aria-hidden="true" className={cx("mt-0.5 size-5 shrink-0", icon)} strokeWidth={1.8} />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? (
          <div className={cx("text-muted", title ? "mt-0.5" : undefined)}>{children}</div>
        ) : null}
      </div>
    </div>
  );
}
