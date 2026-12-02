"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field, Select, TextInput } from "@/components/ui/field";

type OrganizationOption = { id: string; name: string };

export function VenueCreateForm({
  organizations,
  defaultOrganizationId,
}: {
  organizations: OrganizationOption[];
  defaultOrganizationId?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [slug, setSlug] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/dashboard/venues", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: String(formData.get("name") ?? ""),
          slug: String(formData.get("slug") ?? ""),
          organizationId: String(formData.get("organizationId") ?? ""),
        }),
      });
      const result = await response.json().catch(() => null);

      if (!response.ok) {
        setError(result?.error ?? "Не удалось создать заведение.");
        return;
      }

      const venueId = result?.data?.id;
      router.push(venueId ? `/dashboard/venues/${venueId}/settings` : "/dashboard");
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      {error ? <Callout tone="danger">{error}</Callout> : null}
      <Field
        label="Название заведения"
        tip="Так заведение называется в кабинете и на странице меню."
      >
        <TextInput id="venue-name" name="name" required minLength={2} maxLength={120} />
      </Field>
      <Field
        label="Адрес меню"
        tip="Короткий адрес страницы меню: латинские буквы, цифры и дефисы, например my-cafe."
        hint={
          <span id="venue-slug-help" className="leading-5">
            Строчные латинские буквы, цифры и дефисы. Адрес меню напечатан на QR-кодах — меняйте
            осторожно, старый адрес продолжит работать.
          </span>
        }
      >
        <div className="flex h-10 w-full overflow-hidden rounded-xl border border-line-strong bg-surface-2 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30 hover:border-faint">
          <span className="flex items-center border-r border-line-strong bg-raised px-3 text-sm font-normal text-muted">
            /r/
          </span>
          <input
            id="venue-slug"
            name="slug"
            required
            maxLength={48}
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            placeholder="my-cafe"
            className="min-w-0 flex-1 bg-transparent px-3 text-sm text-fg outline-none placeholder:text-faint"
            aria-describedby="venue-slug-help"
          />
        </div>
        <span className="text-sm font-normal text-muted" aria-live="polite">
          Гости откроют меню по адресу:{" "}
          <span className="font-medium break-all text-fg">…/r/{slug || "адрес"}</span>
        </span>
      </Field>
      <Field label="Организация" tip="Заведение принадлежит организации и входит в её список.">
        <Select
          id="organizationId"
          name="organizationId"
          required
          defaultValue={defaultOrganizationId ?? ""}
        >
          <option value="" disabled>
            Выберите организацию
          </option>
          {organizations.map((organization) => (
            <option key={organization.id} value={organization.id}>
              {organization.name}
            </option>
          ))}
        </Select>
      </Field>
      <Callout tone="ok">
        После создания запустится пробный период 7 дней — меню сразу будет доступно гостям.
      </Callout>
      <div>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={pending || organizations.length === 0}
        >
          {pending ? "Создание…" : "Создать заведение"}
        </Button>
      </div>
    </form>
  );
}
