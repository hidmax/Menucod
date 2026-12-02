"use client";

import { Check, ChefHat, Copy, Link2, LoaderCircle, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { Field, TextInput } from "@/components/ui/field";

type Created = {
  name: string;
  added: number;
  shareToken: string;
  manageToken: string;
};

function originUrl(path: string): string {
  return `${window.location.origin}${path}`;
}

export function ChefCreate() {
  const [name, setName] = useState("");
  const [publicUrl, setPublicUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState<"share" | "manage" | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const venueId = new URLSearchParams(window.location.search).get("venueId");
      const response = await fetch("/api/chef", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, publicUrl, ...(venueId ? { venueId } : {}) }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        const fieldMessage = Object.values(
          (result?.fieldErrors ?? {}) as Record<string, string[]>,
        ).flat()[0];
        throw new Error(fieldMessage ?? result?.error ?? "Не удалось создать набор.");
      }
      setCreated(result.data as Created);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось создать набор.");
    } finally {
      setPending(false);
    }
  }

  async function copy(kind: "share" | "manage", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 2000);
    } catch {
      setError("Не удалось скопировать ссылку.");
    }
  }

  const shareUrl = created ? originUrl(`/c/${created.shareToken}`) : "";
  const manageUrl = created ? originUrl(`/chef/m/${created.manageToken}`) : "";

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
      <header className="mb-6 text-center">
        <span className="mx-auto mb-3 inline-flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <ChefHat aria-hidden="true" className="size-6" strokeWidth={1.7} />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">Форма заполнения меню</h1>
        <p className="mt-1.5 text-sm text-muted">
          Отдельный инструмент для шеф-поваров. Фото берутся по ссылке с Яндекс.Диска и открываются
          напрямую — ничего не скачивается.
        </p>
      </header>

      {error ? <Callout tone="danger">{error}</Callout> : null}

      {!created ? (
        <Card>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <Field label="Название набора" hint="Например, «Меню „Ужин“ — ноябрь».">
              <TextInput
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                minLength={2}
                maxLength={100}
                autoComplete="off"
                placeholder="Название"
                data-autofocus
              />
            </Field>
            <Field
              label="Ссылка на папку Яндекс.Диска"
              hint="Поделитесь папкой по ссылке и вставьте её сюда (disk.yandex.ru/d/…)."
            >
              <TextInput
                type="url"
                value={publicUrl}
                onChange={(event) => setPublicUrl(event.target.value)}
                required
                inputMode="url"
                autoComplete="off"
                placeholder="https://disk.yandex.ru/d/…"
              />
            </Field>
            <div>
              <Button
                type="submit"
                variant="primary"
                block
                disabled={pending || !name.trim() || !publicUrl.trim()}
              >
                {pending ? (
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <Plus aria-hidden="true" className="size-4" />
                )}
                {pending ? "Создаём…" : "Создать набор"}
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          <Callout tone="ok" title={`Готово: «${created.name}»`}>
            Добавлено фотографий: {created.added}.
          </Callout>

          <Card className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-fg">Ссылка для шеф-повара</p>
            <p className="text-sm break-all text-muted">{shareUrl}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => void copy("share", shareUrl)}>
                {copied === "share" ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : (
                  <Copy aria-hidden="true" className="size-4" />
                )}
                {copied === "share" ? "Скопировано" : "Скопировать"}
              </Button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-4 text-sm font-medium text-fg transition-colors hover:bg-raised"
              >
                <Link2 aria-hidden="true" className="size-4" />
                Открыть
              </a>
            </div>
          </Card>

          <Card className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-fg">Ссылка управления (для вас)</p>
            <p className="text-sm break-all text-muted">{manageUrl}</p>
            <p className="text-xs text-warn">
              Сохраните эту ссылку — по ней вы смотрите подписи, выгружаете CSV/JSON и удаляете
              набор. Вход в систему не нужен.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void copy("manage", manageUrl)}>
                {copied === "manage" ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : (
                  <Copy aria-hidden="true" className="size-4" />
                )}
                {copied === "manage" ? "Скопировано" : "Скопировать"}
              </Button>
              <a
                href={manageUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-4 text-sm font-medium text-fg transition-colors hover:bg-raised"
              >
                <Link2 aria-hidden="true" className="size-4" />
                Открыть
              </a>
            </div>
          </Card>

          <Button variant="ghost" onClick={() => setCreated(null)}>
            Создать ещё один набор
          </Button>
        </div>
      )}
    </main>
  );
}
