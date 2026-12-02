"use client";

import { Check, Copy, Download, FileJson, Link2, Plus, Trash2, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Checkbox, TextInput } from "@/components/ui/field";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import type { ChefItemDto, ChefVariant } from "@/lib/chef/types";
import { kopecksToRubles } from "@/lib/menu/money";

type Collection = {
  id: string;
  name: string;
  shareToken: string;
  sourceUrl: string | null;
  venueId: string | null;
  convertedAt: Date | string | null;
  createdAt: Date | string;
  items: ChefItemDto[];
};

function shareUrl(token: string): string {
  return `${window.location.origin}/c/${encodeURIComponent(token)}`;
}

function formatRubles(kopecks: number | null): string {
  return kopecks === null ? "" : kopecksToRubles(kopecks).replace(".", ",");
}

function unitLabel(unit: string | null): string {
  return unit === "G" ? "г" : unit === "ML" ? "мл" : unit === "PCS" ? "шт" : "";
}

function variantsText(variants: ChefVariant[]): string {
  return variants
    .map((variant) => {
      const parts = [variant.label, `${formatRubles(variant.priceKopecks)} ₽`];
      if (variant.weightValue != null)
        parts.push(`${variant.weightValue} ${unitLabel(variant.weightUnit)}`);
      return parts.filter(Boolean).join(" — ");
    })
    .join("; ");
}

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function buildCsv(items: ChefItemDto[]): string {
  const header = [
    "Раздел",
    "Название",
    "Описание",
    "Цена, ₽",
    "Вес",
    "Ед.",
    "Калории",
    "Белки",
    "Жиры",
    "Углеводы",
    "Острота",
    "Аллергены",
    "Размеры",
  ];
  const escape = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const rows = items.map((item) =>
    [
      item.category,
      item.name,
      item.description,
      formatRubles(item.priceKopecks),
      item.weightValue?.toString() ?? "",
      unitLabel(item.weightUnit),
      item.calories?.toString() ?? "",
      item.proteins?.toString() ?? "",
      item.fats?.toString() ?? "",
      item.carbs?.toString() ?? "",
      String(item.spiciness),
      item.allergens.join(", "),
      variantsText(item.variants),
    ]
      .map((cell) => escape(cell))
      .join(","),
  );
  return `\uFEFF${[header.map(escape).join(","), ...rows].join("\r\n")}`;
}

function groupByCategory(items: ChefItemDto[]): [string, ChefItemDto[]][] {
  const groups = new Map<string, ChefItemDto[]>();
  for (const item of items) {
    const key = item.category.trim() || "Без раздела";
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.entries()];
}

export function ChefManage({
  manageToken,
  collection,
}: {
  manageToken: string;
  collection: Collection;
}) {
  const router = useRouter();
  const [items, setItems] = useState<ChefItemDto[]>(collection.items);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const [toDelete, setToDelete] = useState(false);
  const [converted, setConverted] = useState(Boolean(collection.convertedAt));
  const [converting, setConverting] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [withPhotos, setWithPhotos] = useState(false);

  const filled = items.filter((item) => item.filledAt).length;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl(collection.shareToken));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Не удалось скопировать ссылку.");
    }
  }

  async function reloadItems() {
    const response = await fetch(`/api/chef/m/${encodeURIComponent(manageToken)}`);
    const result = await response.json().catch(() => null);
    if (response.ok && result?.data?.items) setItems(result.data.items);
  }

  async function submitImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/chef/m/${encodeURIComponent(manageToken)}/import`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ publicUrl: importUrl }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось добавить фотографии.");
      setNotice(`Добавлено фотографий: ${result.data.added}.`);
      setImportUrl("");
      setImporting(false);
      await reloadItems();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Не удалось добавить фотографии.",
      );
    } finally {
      setPending(false);
    }
  }

  async function confirmDelete() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/chef/m/${encodeURIComponent(manageToken)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "Не удалось удалить форму.");
      }
      router.push("/chef");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось удалить форму.");
      setToDelete(false);
    } finally {
      setPending(false);
    }
  }

  async function deleteItem(itemId: string) {
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        `/api/chef/m/${encodeURIComponent(manageToken)}/items/${encodeURIComponent(itemId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "Не удалось удалить фото.");
      }
      setItems((current) => current.filter((item) => item.id !== itemId));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось удалить фото.");
    } finally {
      setPending(false);
    }
  }

  async function convert(withPhotos: boolean) {
    setConverting(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/chef/m/${encodeURIComponent(manageToken)}/convert`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ withPhotos }),
      });
      const result = await response.json().catch(() => null);
      if (response.status === 401) {
        router.push(`/login?next=/chef/m/${encodeURIComponent(manageToken)}`);
        return;
      }
      if (!response.ok) throw new Error(result?.error ?? "Не удалось преобразовать форму.");
      setConverted(true);
      setConvertOpen(false);
      const skippedNote = result.data.skipped
        ? `, пропущено без названия — ${result.data.skipped}`
        : "";
      const photoNote = result.data.photosQueued
        ? ". Фото переносятся в фоне — обновите страницу через пару минут."
        : "";
      setNotice(
        `Готово: создано разделов — ${result.data.categories}, блюд — ${result.data.dishes}${skippedNote}${photoNote}`,
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Не удалось преобразовать форму.",
      );
    } finally {
      setConverting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.18em] text-faint uppercase">
            Форма заполнения меню
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] text-fg sm:text-3xl">
            {collection.name}
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            {converted ? (
              <Badge tone="ok">Преобразована в меню</Badge>
            ) : (
              <>
                Подписано {filled} из {items.length}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              download(`menu-${collection.name}.csv`, buildCsv(items), "text/csv;charset=utf-8")
            }
          >
            <Download aria-hidden="true" className="size-4" />
            CSV
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              download(
                `menu-${collection.name}.json`,
                JSON.stringify(items, null, 2),
                "application/json",
              )
            }
          >
            <FileJson aria-hidden="true" className="size-4" />
            JSON
          </Button>
          {!converted && collection.venueId ? (
            <Button variant="primary" onClick={() => setConvertOpen(true)} disabled={converting}>
              <Check aria-hidden="true" className="size-4" />
              Превратить в меню
            </Button>
          ) : null}
          {!converted ? (
            <Button variant="secondary" onClick={() => void copyLink()}>
              {copied ? (
                <Check aria-hidden="true" className="size-4" />
              ) : (
                <Copy aria-hidden="true" className="size-4" />
              )}
              {copied ? "Скопировано" : "Ссылка для шефа"}
            </Button>
          ) : null}
          <Button variant="danger" onClick={() => setToDelete(true)}>
            <Trash2 aria-hidden="true" className="size-4" />
            Удалить
          </Button>
        </div>
      </header>

      {error ? <Callout tone="danger">{error}</Callout> : null}
      {notice ? <Callout tone="ok">{notice}</Callout> : null}
      {!converted && !collection.venueId ? (
        <Callout tone="warn" title="Форма не привязана к заведению">
          Создайте форму из настроек заведения, чтобы её можно было превратить в меню.
        </Callout>
      ) : null}

      <Card className="mb-6">
        <CardHeader
          title="Ссылка для шеф-повара"
          description="Отправьте её в любой мессенджер. Шеф подписывает фото на телефоне, ничего не скачивая."
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <p className="min-w-0 flex-1 text-sm break-all text-muted">
            {shareUrl(collection.shareToken)}
          </p>
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" onClick={() => void copyLink()}>
              {copied ? (
                <Check aria-hidden="true" className="size-4" />
              ) : (
                <Copy aria-hidden="true" className="size-4" />
              )}
              {copied ? "Скопировано" : "Скопировать"}
            </Button>
            <a
              href={shareUrl(collection.shareToken)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-4 text-sm font-medium text-fg transition-colors hover:bg-raised"
            >
              <Link2 aria-hidden="true" className="size-4" />
              Открыть
            </a>
          </div>
        </div>
      </Card>

      {importing ? (
        <Card className="mb-6">
          <CardHeader
            title="Добавить фотографии"
            description="Вставьте ссылку на папку Яндекс.Диска."
          />
          <form onSubmit={submitImport} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Ссылка на папку Яндекс.Диска" className="min-w-0 flex-1">
              <TextInput
                type="url"
                value={importUrl}
                onChange={(event) => setImportUrl(event.target.value)}
                placeholder="https://disk.yandex.ru/d/…"
                required
                inputMode="url"
                autoComplete="off"
                autoFocus
              />
            </Field>
            <Button type="submit" variant="primary" disabled={pending || !importUrl.trim()}>
              <Plus aria-hidden="true" className="size-4" />
              {pending ? "Добавление…" : "Добавить"}
            </Button>
            <Button variant="ghost" onClick={() => setImporting(false)} disabled={pending}>
              <X aria-hidden="true" className="size-4" />
            </Button>
          </form>
        </Card>
      ) : (
        <div className="mb-6 flex justify-end">
          {!converted ? (
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <Plus aria-hidden="true" className="size-4" />
              Добавить фотографии
            </Button>
          ) : null}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={<Link2 aria-hidden="true" className="size-8" strokeWidth={1.6} />}
          title="Фотографий пока нет"
          action={
            <Button variant="primary" onClick={() => setImporting(true)}>
              Добавить фотографии
            </Button>
          }
        >
          Добавьте фотографии по ссылке на папку Яндекс.Диска.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {groupByCategory(items).map(([category, groupItems]) => (
            <Card key={category} className="p-4 sm:p-5">
              <h2 className="mb-4 text-lg font-semibold tracking-tight [overflow-wrap:anywhere] text-fg">
                {category}
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {groupItems.map((item) => (
                  <div
                    key={item.id}
                    className="group relative flex flex-col gap-2 rounded-2xl border border-line bg-surface-2/40 p-2"
                  >
                    <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-line bg-canvas">
                      {item.imageUrl ? (
                        <Image
                          src={item.imageUrl}
                          alt={item.name || "Фото блюда"}
                          fill
                          unoptimized
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          sizes="(max-width: 640px) 50vw, 220px"
                          className="object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-1 px-1">
                      <p
                        className="min-w-0 truncate text-sm font-medium text-fg"
                        title={item.name || "Без названия"}
                      >
                        {item.name || "Без названия"}
                      </p>
                      {item.filledAt ? <Badge tone="ok">✓</Badge> : null}
                    </div>
                    {!converted ? (
                      <button
                        type="button"
                        aria-label="Удалить фото"
                        onClick={() => void deleteItem(item.id)}
                        disabled={pending}
                        className="absolute top-2.5 right-2.5 inline-flex size-7 items-center justify-center rounded-lg bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100"
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {convertOpen ? (
        <Modal
          title="Превратить в меню"
          description="По заполненной форме будут созданы разделы и блюда. Форма закроется — правки по ссылке шефа станут недоступны."
          onClose={() => setConvertOpen(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConvertOpen(false)} disabled={converting}>
                Отмена
              </Button>
              <Button
                variant="primary"
                onClick={() => void convert(withPhotos)}
                disabled={converting}
              >
                {converting ? "Преобразование…" : "Превратить в меню"}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <Checkbox
              label="Перенести фото из Яндекса в меню"
              checked={withPhotos}
              onChange={(event) => setWithPhotos(event.target.checked)}
            />
            <p className="text-xs text-muted">
              Переносятся только готовые WebP (до 2 МБ, не больше 1200 × 1200 px) — они копируются в
              хранилище без обработки. Остальные фото загрузите вручную в конструкторе.
            </p>
          </div>
        </Modal>
      ) : null}

      {toDelete ? (
        <ConfirmDialog
          title="Удалить форму?"
          message={
            <>
              Форма «{collection.name}» и все подписи будут удалены без возможности восстановления.
            </>
          }
          confirmLabel="Удалить"
          pending={pending}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setToDelete(false)}
        />
      ) : null}
    </main>
  );
}
