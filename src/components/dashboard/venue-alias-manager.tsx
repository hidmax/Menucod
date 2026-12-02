"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";

type AliasRecord = { id: string; oldSlug: string; createdAt: Date };

export function VenueAliasManager({
  venueId,
  currentSlug,
  aliases,
}: {
  venueId: string;
  currentSlug: string;
  aliases: AliasRecord[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setSuccess("");
    const form = event.currentTarget;
    const formData = new FormData(form);

    try {
      const response = await fetch(`/api/dashboard/venues/${encodeURIComponent(venueId)}/aliases`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: String(formData.get("slug") ?? "") }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setError(result?.error ?? "Не удалось добавить старый адрес.");
        return;
      }
      form.reset();
      setSuccess("Старый адрес добавлен. Теперь он перенаправляет на актуальный.");
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Старые адреса меню"
        description={
          <>
            Старые адреса перенаправляются на <code>/r/{currentSlug}</code> (перенаправление 301).
          </>
        }
      />
      <form onSubmit={submit} className="flex flex-col gap-3">
        {error ? <Callout tone="danger">{error}</Callout> : null}
        {success ? <Callout tone="ok">{success}</Callout> : null}
        <div className="flex flex-col gap-3">
          <Field
            label="Старый адрес"
            tip="Добавьте адрес, на который уже ведут напечатанные QR-коды, — он будет открывать текущее меню."
            hint="Используйте адреса, на которые уже ведут напечатанные QR-коды."
          >
            <div className="flex h-10 min-w-0 overflow-hidden rounded-xl border border-line-strong bg-surface-2 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30 hover:border-faint">
              <span className="flex items-center border-r border-line-strong bg-raised px-3 text-sm font-normal text-muted">
                /r/
              </span>
              <input
                id="venue-alias"
                name="slug"
                required
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                maxLength={48}
                className="min-w-0 flex-1 bg-transparent px-3 text-sm font-normal text-fg outline-none placeholder:text-faint"
                placeholder="new-venue"
              />
            </div>
          </Field>
          <Button type="submit" variant="secondary" disabled={pending} className="self-start">
            {pending ? "Добавление…" : "Добавить адрес"}
          </Button>
        </div>
      </form>
      {aliases.length > 0 ? (
        <ul className="mt-2 divide-y divide-line border-t border-line">
          {aliases.map((alias) => (
            <li
              key={alias.id}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5 text-sm"
            >
              <code className="break-all">/r/{alias.oldSlug}</code>
              <span className="text-xs text-muted">301 → /r/{currentSlug}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted">Пока нет старых адресов.</p>
      )}
    </Card>
  );
}
