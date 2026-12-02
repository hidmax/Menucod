"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field, TextInput } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/modal";

type OrganizationFormProps = {
  organizationId?: string;
  initialName?: string;
  initialInn?: string | null;
};

export function OrganizationForm({
  organizationId,
  initialName = "",
  initialInn = "",
}: OrganizationFormProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmingArchive, setConfirmingArchive] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setSuccess("");

    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch(
        organizationId
          ? `/api/dashboard/organizations/${encodeURIComponent(organizationId)}`
          : "/api/dashboard/organizations",
        {
          method: organizationId ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: String(formData.get("name") ?? ""),
            inn: String(formData.get("inn") ?? ""),
          }),
        },
      );
      const result = await response.json().catch(() => null);

      if (!response.ok) {
        setError(result?.error ?? "Не удалось сохранить организацию.");
        return;
      }

      setSuccess("Изменения сохранены.");
      if (!organizationId && result?.data?.id) {
        router.push(`/dashboard/organizations/${result.data.id}`);
        router.refresh();
        return;
      }
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером.");
    } finally {
      setPending(false);
    }
  }

  async function archive() {
    if (!organizationId) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        `/api/dashboard/organizations/${encodeURIComponent(organizationId)}`,
        { method: "DELETE" },
      );
      const result = response.status === 204 ? null : await response.json().catch(() => null);
      if (!response.ok) {
        setConfirmingArchive(false);
        setError(result?.error ?? "Не удалось архивировать организацию.");
        return;
      }
      router.push("/dashboard/organizations");
      router.refresh();
    } catch {
      setConfirmingArchive(false);
      setError("Не удалось связаться с сервером.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {success ? <Callout tone="ok">{success}</Callout> : null}
      <Field label="Название организации">
        <TextInput
          id="organization-name"
          name="name"
          required
          minLength={2}
          maxLength={120}
          defaultValue={initialName}
        />
      </Field>
      <Field
        label={
          <>
            ИНН <span className="font-normal text-muted">необязательно</span>
          </>
        }
        tip="10 цифр для юрлица, 12 для ИП. Можно оставить пустым и указать позже."
      >
        <TextInput
          id="organization-inn"
          name="inn"
          inputMode="numeric"
          maxLength={12}
          defaultValue={initialInn ?? ""}
          placeholder="10 или 12 цифр"
        />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" size="lg" disabled={pending}>
          {pending ? "Сохранение…" : organizationId ? "Сохранить" : "Создать организацию"}
        </Button>
        {organizationId ? (
          <Button
            variant="danger"
            size="lg"
            disabled={pending}
            onClick={() => setConfirmingArchive(true)}
          >
            Архивировать
          </Button>
        ) : null}
      </div>
      {confirmingArchive ? (
        <ConfirmDialog
          title="Архивировать организацию?"
          message="Организация исчезнет из списков. Если в ней есть активные заведения, сначала архивируйте их — иначе архивация не пройдёт."
          confirmLabel="Архивировать"
          pending={pending}
          onConfirm={archive}
          onCancel={() => setConfirmingArchive(false)}
        />
      ) : null}
    </form>
  );
}
