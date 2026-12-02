import type { Metadata } from "next";
import { connection } from "next/server";

import { AccessDenied, SessionExpired } from "@/components/access-state";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/guards";
import { cx } from "@/lib/cx";
import { AUDIT_ACTION_LABELS, formatDateTime } from "@/lib/labels";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Журнал аудита — DigitalMenu",
};

export const instant = false;

type Severity = "danger" | "warn" | null;

const FAILURE_ACTIONS = new Set(["USER_LOGIN_FAILED", "PASSWORD_RESET_EMAIL_FAILED"]);

function severityOf(action: string): Severity {
  if (FAILURE_ACTIONS.has(action)) return "danger";
  if (/^(SUBSCRIPTION|INVOICE|STAFF)_/.test(action)) return "warn";
  return null;
}

function SeverityMarker({ severity }: { severity: Severity }) {
  if (!severity) return null;
  const label = severity === "danger" ? "Ошибка" : "Важное изменение";
  return (
    <span
      title={label}
      className={cx(
        "mt-1.5 inline-block size-2 shrink-0 rounded-full",
        severity === "danger" ? "bg-danger" : "bg-warn",
      )}
    >
      <span className="sr-only">{label}</span>
    </span>
  );
}

type AuditRow = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  payloadJson: unknown;
  createdAt: Date;
  actor: { name: string; email: string } | null;
};

function ActorCell({ actor }: { actor: AuditRow["actor"] }) {
  return actor ? (
    <>
      <div className="[overflow-wrap:anywhere] text-fg">{actor.name}</div>
      <div className="[overflow-wrap:anywhere] text-muted">{actor.email}</div>
    </>
  ) : (
    <span className="text-muted">система / аноним</span>
  );
}

function PayloadCell({ payload }: { payload: unknown }) {
  if (!payload) return <span className="text-muted">—</span>;
  return (
    <details>
      <summary className="inline-flex min-h-8 cursor-pointer items-center text-primary hover:underline">
        показать
      </summary>
      <pre className="mt-2 max-h-72 overflow-auto rounded-lg border border-line bg-canvas p-3 font-mono text-[11px] leading-4 text-fg">
        {JSON.stringify(payload, null, 2)}
      </pre>
    </details>
  );
}

export default async function AuditPage() {
  await connection();
  const user = await getCurrentUser();

  if (!user) return <SessionExpired />;
  if (user.globalRole !== "OWNER") {
    return <AccessDenied message="Журнал аудита доступен только владельцу платформы." />;
  }

  const logs: AuditRow[] = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      action: true,
      entityType: true,
      entityId: true,
      payloadJson: true,
      createdAt: true,
      actor: { select: { name: true, email: true } },
    },
  });

  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Владелец платформы"
        title="Журнал аудита"
        description="Последние 100 критичных действий. Оранжевый маркер — изменения подписок, счетов и менеджеров, красный — ошибки и неудачные входы."
      />

      {logs.length === 0 ? (
        <EmptyState title="Записей пока нет">
          Здесь появятся входы, изменения подписок, счетов и ролей.
        </EmptyState>
      ) : (
        <>
          <Card className="hidden overflow-hidden p-0 sm:p-0 md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-surface-2 text-xs tracking-wide text-faint uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Время (МСК)</th>
                  <th className="px-4 py-3 font-medium">Действие</th>
                  <th className="px-4 py-3 font-medium">Автор</th>
                  <th className="px-4 py-3 font-medium">Объект</th>
                  <th className="px-4 py-3 font-medium">Данные</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.map((log) => {
                  const severity = severityOf(log.action);
                  return (
                    <tr
                      key={log.id}
                      className={cx(
                        "align-top",
                        severity === "danger" && "bg-danger-soft/30",
                        severity === "warn" && "bg-warn-soft/30",
                      )}
                    >
                      <td
                        className={cx(
                          "border-l-[3px] border-l-transparent px-4 py-3 text-xs whitespace-nowrap text-muted",
                          severity === "danger" && "border-l-danger",
                          severity === "warn" && "border-l-warn",
                        )}
                      >
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-2">
                          <SeverityMarker severity={severity} />
                          <div className="min-w-0">
                            <div
                              className={cx(
                                "font-medium [overflow-wrap:anywhere]",
                                severity === "danger"
                                  ? "text-danger"
                                  : severity === "warn"
                                    ? "text-warn"
                                    : "text-fg",
                              )}
                            >
                              {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                            </div>
                            <div className="font-mono text-[11px] [overflow-wrap:anywhere] text-faint">
                              {log.action}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <ActorCell actor={log.actor} />
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="text-fg">{log.entityType}</div>
                        <code className="[overflow-wrap:anywhere] text-muted">{log.entityId}</code>
                      </td>
                      <td className="max-w-[320px] px-4 py-3 text-xs">
                        <PayloadCell payload={log.payloadJson} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <div className="flex flex-col gap-3 md:hidden">
            {logs.map((log) => {
              const severity = severityOf(log.action);
              return (
                <article
                  key={log.id}
                  className={cx(
                    "flex min-w-0 flex-col gap-2 rounded-2xl border p-4 text-xs",
                    severity === "danger"
                      ? "border-danger/40 bg-danger-soft/40"
                      : severity === "warn"
                        ? "border-warn/40 bg-warn-soft/40"
                        : "border-line bg-surface",
                  )}
                >
                  <div className="flex gap-2">
                    <SeverityMarker severity={severity} />
                    <div className="min-w-0">
                      <div
                        className={cx(
                          "text-sm font-medium [overflow-wrap:anywhere]",
                          severity === "danger"
                            ? "text-danger"
                            : severity === "warn"
                              ? "text-warn"
                              : "text-fg",
                        )}
                      >
                        {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                      </div>
                      <div className="font-mono text-[11px] [overflow-wrap:anywhere] text-faint">
                        {log.action}
                      </div>
                    </div>
                  </div>
                  <div className="text-muted">{formatDateTime(log.createdAt)}</div>
                  <div>
                    <span className="text-faint">Автор: </span>
                    <ActorCell actor={log.actor} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-faint">Объект: </span>
                    <span className="text-fg">{log.entityType}</span>{" "}
                    <code className="[overflow-wrap:anywhere] text-muted">{log.entityId}</code>
                  </div>
                  <PayloadCell payload={log.payloadJson} />
                </article>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
