"use client";

import {
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  RotateCcw,
  UserPlus,
  UserRoundX,
  Wand2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, TextInput } from "@/components/ui/field";
import { Hint } from "@/components/ui/hint";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";

export type StaffRow = {
  id: string;
  name: string;
  email: string;
  lastLoginAt: Date | null;
  createdAt: Date;
  deletedAt: Date | null;
};

type Dialog =
  | { kind: "create" }
  | { kind: "edit"; manager: StaffRow }
  | { kind: "password"; manager: StaffRow }
  | { kind: "deactivate"; manager: StaffRow };

const LETTERS = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const PASSWORD_LENGTH = 14;

function randomIndex(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

function pick(alphabet: string): string {
  return alphabet[randomIndex(alphabet.length)];
}

function generatePassword(): string {
  const chars = [pick(LETTERS), pick(DIGITS)];
  while (chars.length < PASSWORD_LENGTH) chars.push(pick(LETTERS + DIGITS));
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = randomIndex(index + 1);
    [chars[index], chars[swap]] = [chars[swap], chars[index]];
  }
  return chars.join("");
}

const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium",
  timeZone: "Europe/Moscow",
});
const dateTimeFormatter = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Moscow",
});

function formatLastLogin(value: Date | null): string {
  return value ? dateTimeFormatter.format(new Date(value)) : "Ещё не входил";
}

async function sendJson(url: string, method: "POST" | "PATCH", body: unknown, fallback: string) {
  const response = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const fieldMessage = Object.values(
      (result?.fieldErrors ?? {}) as Record<string, string[]>,
    ).flat()[0];
    throw new Error(fieldMessage ?? result?.error ?? fallback);
  }
  return result;
}

function PasswordField({
  value,
  onChange,
  label = "Пароль",
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  const [visible, setVisible] = useState(false);
  const inputId = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 text-sm font-medium text-fg">
        <label htmlFor={inputId}>{label}</label>
        <Hint>Минимум 10 символов, хотя бы одна буква и одна цифра, не более 72 байт.</Hint>
      </div>
      <div className="flex gap-2">
        <TextInput
          id={inputId}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required
          minLength={10}
          maxLength={72}
          autoComplete="new-password"
          spellCheck={false}
          className="min-w-0 flex-1 font-mono"
        />
        <Button
          variant="secondary"
          className="w-10 px-0"
          aria-label={visible ? "Скрыть пароль" : "Показать пароль"}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? (
            <EyeOff aria-hidden="true" className="size-4" strokeWidth={1.8} />
          ) : (
            <Eye aria-hidden="true" className="size-4" strokeWidth={1.8} />
          )}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            onChange(generatePassword());
            setVisible(true);
          }}
        >
          <Wand2 aria-hidden="true" className="size-4" strokeWidth={1.8} />
          Сгенерировать
        </Button>
        <p className="min-w-0 text-xs text-muted">
          Передайте пароль менеджеру лично; он сможет сменить его через «Забыли пароль?».
        </p>
      </div>
    </div>
  );
}

export function StaffPanel({ managers }: { managers: StaffRow[] }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function openDialog(next: Dialog) {
    setDialogError("");
    setPassword("");
    setName(next.kind === "edit" ? next.manager.name : "");
    setEmail(next.kind === "edit" ? next.manager.email : "");
    setDialog(next);
  }

  function closeDialog() {
    if (pending) return;
    setDialog(null);
    setPassword("");
  }

  async function run(task: () => Promise<void>, success: string, fallback: string) {
    setPending(true);
    setDialogError("");
    setError("");
    setNotice("");
    try {
      await task();
      setNotice(success);
      setDialog(null);
      setPassword("");
      router.refresh();
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : fallback;
      if (dialog) setDialogError(message);
      else setError(message);
    } finally {
      setPending(false);
    }
  }

  function patch(manager: StaffRow, body: unknown, fallback: string) {
    return sendJson(
      `/api/dashboard/staff/${encodeURIComponent(manager.id)}`,
      "PATCH",
      body,
      fallback,
    );
  }

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(
      async () => {
        await sendJson(
          "/api/dashboard/staff",
          "POST",
          { name, email, password },
          "Не удалось создать менеджера.",
        );
      },
      "Менеджер платформы создан.",
      "Не удалось создать менеджера.",
    );
  }

  function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.kind !== "edit") return;
    const { manager } = dialog;
    void run(
      async () => {
        await patch(manager, { action: "update", name, email }, "Не удалось сохранить изменения.");
      },
      "Данные менеджера сохранены.",
      "Не удалось сохранить изменения.",
    );
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.kind !== "password") return;
    const { manager } = dialog;
    void run(
      async () => {
        await patch(manager, { action: "resetPassword", password }, "Не удалось сменить пароль.");
      },
      "Пароль изменён, менеджер будет разлогинен.",
      "Не удалось сменить пароль.",
    );
  }

  function deactivate(manager: StaffRow) {
    void run(
      async () => {
        await patch(manager, { action: "deactivate" }, "Не удалось отключить менеджера.");
      },
      "Менеджер отключён и больше не может войти.",
      "Не удалось отключить менеджера.",
    );
  }

  function restore(manager: StaffRow) {
    void run(
      async () => {
        await patch(manager, { action: "restore" }, "Не удалось восстановить менеджера.");
      },
      "Менеджер восстановлен.",
      "Не удалось восстановить менеджера.",
    );
  }

  function rowActions(manager: StaffRow, size: "sm" | "md") {
    return (
      <>
        <Button
          variant="secondary"
          size={size}
          disabled={pending}
          onClick={() => openDialog({ kind: "edit", manager })}
        >
          <Pencil aria-hidden="true" className="size-4" strokeWidth={1.8} />
          Изменить
        </Button>
        <Button
          variant="secondary"
          size={size}
          disabled={pending}
          onClick={() => openDialog({ kind: "password", manager })}
        >
          <KeyRound aria-hidden="true" className="size-4" strokeWidth={1.8} />
          Новый пароль
        </Button>
        {manager.deletedAt ? (
          <Button variant="warn" size={size} disabled={pending} onClick={() => restore(manager)}>
            <RotateCcw aria-hidden="true" className="size-4" strokeWidth={1.8} />
            Восстановить
          </Button>
        ) : (
          <Button
            variant="danger"
            size={size}
            disabled={pending}
            onClick={() => openDialog({ kind: "deactivate", manager })}
          >
            <UserRoundX aria-hidden="true" className="size-4" strokeWidth={1.8} />
            Отключить
          </Button>
        )}
      </>
    );
  }

  const statusBadge = (manager: StaffRow) =>
    manager.deletedAt ? <Badge tone="danger">Отключён</Badge> : <Badge tone="ok">Активен</Badge>;

  return (
    <>
      <PageHeader
        eyebrow="Владелец платформы"
        title="Менеджеры платформы"
        description="Менеджер платформы редактирует меню и стоп-лист всех заведений, смотрит статусы подписок и QR-коды. Он не выставляет счета, не меняет оформление и организации и не видит суммы счетов."
        actions={
          <Button variant="primary" onClick={() => openDialog({ kind: "create" })}>
            <UserPlus aria-hidden="true" className="size-4" strokeWidth={1.8} />
            Добавить менеджера
          </Button>
        }
      />

      {error ? <Callout tone="danger">{error}</Callout> : null}
      {notice ? <Callout tone="ok">{notice}</Callout> : null}

      {managers.length === 0 ? (
        <EmptyState
          icon={<UserPlus aria-hidden="true" className="size-8" strokeWidth={1.6} />}
          title="Менеджеров платформы пока нет"
          action={
            <Button variant="primary" onClick={() => openDialog({ kind: "create" })}>
              Добавить менеджера
            </Button>
          }
        >
          Создайте менеджера, чтобы он помогал заполнять меню заведений.
        </EmptyState>
      ) : (
        <>
          <Card className="hidden overflow-hidden p-0 sm:p-0 md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-surface-2 text-xs tracking-wide text-faint uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Имя</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Последний вход</th>
                  <th className="px-4 py-3 font-medium">Создан</th>
                  <th className="px-4 py-3 font-medium">Статус</th>
                  <th className="px-4 py-3 font-medium">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {managers.map((manager) => (
                  <tr key={manager.id} className="align-middle hover:bg-surface-2/50">
                    <td className="px-4 py-3 font-medium [overflow-wrap:anywhere] text-fg">
                      {manager.name}
                    </td>
                    <td className="px-4 py-3 [overflow-wrap:anywhere] text-muted">
                      {manager.email}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {formatLastLogin(manager.lastLoginAt)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {dateFormatter.format(new Date(manager.createdAt))}
                    </td>
                    <td className="px-4 py-3">{statusBadge(manager)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">{rowActions(manager, "sm")}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="flex flex-col gap-3 md:hidden">
            {managers.map((manager) => (
              <Card key={manager.id} as="article" className="flex flex-col gap-3 p-4 sm:p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold [overflow-wrap:anywhere] text-fg">
                      {manager.name}
                    </h3>
                    <p className="mt-0.5 text-sm [overflow-wrap:anywhere] text-muted">
                      {manager.email}
                    </p>
                  </div>
                  {statusBadge(manager)}
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-faint">Последний вход</dt>
                    <dd className="mt-0.5 text-muted">{formatLastLogin(manager.lastLoginAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-faint">Создан</dt>
                    <dd className="mt-0.5 text-muted">
                      {dateFormatter.format(new Date(manager.createdAt))}
                    </dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-2">{rowActions(manager, "md")}</div>
              </Card>
            ))}
          </div>
        </>
      )}

      {dialog?.kind === "create" ? (
        <Modal
          title="Добавить менеджера"
          description="Менеджер входит по email и паролю, которые вы зададите."
          onClose={closeDialog}
          footer={
            <>
              <Button variant="ghost" onClick={closeDialog} disabled={pending}>
                Отмена
              </Button>
              <Button type="submit" form="staff-create-form" variant="primary" disabled={pending}>
                {pending ? "Создание…" : "Создать менеджера"}
              </Button>
            </>
          }
        >
          <form id="staff-create-form" onSubmit={submitCreate} className="flex flex-col gap-4">
            {dialogError ? <Callout tone="danger">{dialogError}</Callout> : null}
            <Field label="Имя">
              <TextInput
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                minLength={2}
                maxLength={100}
                autoComplete="off"
                data-autofocus
              />
            </Field>
            <Field label="Email">
              <TextInput
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                maxLength={254}
                autoComplete="off"
              />
            </Field>
            <PasswordField value={password} onChange={setPassword} />
          </form>
        </Modal>
      ) : null}

      {dialog?.kind === "edit" ? (
        <Modal
          title="Изменить менеджера"
          onClose={closeDialog}
          footer={
            <>
              <Button variant="ghost" onClick={closeDialog} disabled={pending}>
                Отмена
              </Button>
              <Button type="submit" form="staff-edit-form" variant="primary" disabled={pending}>
                {pending ? "Сохранение…" : "Сохранить"}
              </Button>
            </>
          }
        >
          <form id="staff-edit-form" onSubmit={submitEdit} className="flex flex-col gap-4">
            {dialogError ? <Callout tone="danger">{dialogError}</Callout> : null}
            <Field label="Имя">
              <TextInput
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                minLength={2}
                maxLength={100}
                data-autofocus
              />
            </Field>
            <Field label="Email">
              <TextInput
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                maxLength={254}
              />
            </Field>
          </form>
        </Modal>
      ) : null}

      {dialog?.kind === "password" ? (
        <Modal
          title="Новый пароль"
          description={`Менеджер ${dialog.manager.name} будет разлогинен на всех устройствах.`}
          onClose={closeDialog}
          footer={
            <>
              <Button variant="ghost" onClick={closeDialog} disabled={pending}>
                Отмена
              </Button>
              <Button type="submit" form="staff-password-form" variant="primary" disabled={pending}>
                {pending ? "Сохранение…" : "Сменить пароль"}
              </Button>
            </>
          }
        >
          <form id="staff-password-form" onSubmit={submitPassword} className="flex flex-col gap-4">
            {dialogError ? <Callout tone="danger">{dialogError}</Callout> : null}
            <PasswordField label="Новый пароль" value={password} onChange={setPassword} />
          </form>
        </Modal>
      ) : null}

      {dialog?.kind === "deactivate" ? (
        <ConfirmDialog
          title="Отключить менеджера?"
          message={
            <>
              {dialog.manager.name} ({dialog.manager.email}) будет разлогинен и не сможет войти,
              пока вы не восстановите доступ.
              {dialogError ? <span className="mt-2 block text-danger">{dialogError}</span> : null}
            </>
          }
          confirmLabel="Отключить"
          pending={pending}
          onConfirm={() => deactivate(dialog.manager)}
          onCancel={closeDialog}
        />
      ) : null}
    </>
  );
}
