"use client";

import { ImageUp, Trash2, X } from "lucide-react";
import Image from "next/image";
import { useState, type FormEvent } from "react";

import {
  DRAWN_CATEGORY_ICON_KEYS,
  MENU_CATEGORY_ICONS,
  SUPERSEDED_ICON_KEYS,
} from "@/components/menu/menu-icons";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Field, TextInput } from "@/components/ui/field";
import { cx } from "@/lib/cx";
import type { PublicMenuTheme } from "@/lib/menu/public-types";
import { CATEGORY_ICON_KEYS } from "@/lib/menu/validation";

import type { MenuCategory } from "./types";

const DRAWN_KEYS: readonly string[] = DRAWN_CATEGORY_ICON_KEYS;
const OTHER_ICON_KEYS = CATEGORY_ICON_KEYS.filter(
  (key) => !DRAWN_KEYS.includes(key) && !SUPERSEDED_ICON_KEYS.includes(key),
);

type IconSelection = {
  iconKey: string | null;
  iconImageKey: string | null;
  iconImageUrl: string | null;
};

/** Настройки раздела: название и иконка (готовый значок или своя до 50×50 px). Новый раздел встаёт в начало меню. */
export function CategoryForm({
  venueId,
  theme,
  category,
  locked,
  onSaved,
  onCancel,
}: {
  venueId: string;
  /** Тема меню: значки показываются в её цветах, как увидит гость. */
  theme: Pick<PublicMenuTheme, "backgroundColor" | "textColor">;
  /** Не задан при создании нового раздела. */
  category: MenuCategory | null;
  locked: boolean;
  onSaved: (id: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState<IconSelection>({
    iconKey: category?.iconKey ?? null,
    iconImageKey: category?.iconImageKey ?? null,
    iconImageUrl: category?.iconImageUrl ?? null,
  });
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const disabled = locked || pending;

  async function uploadIcon(file?: File) {
    if (!file) return;
    setUploading(true);
    setError("");
    const form = new FormData();
    form.set("venueId", venueId);
    form.set("preset", "icon");
    form.set("file", file);
    try {
      const response = await fetch("/api/uploads", { method: "POST", body: form });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось загрузить иконку.");
      setIcon({ iconKey: null, iconImageKey: result.data.key, iconImageUrl: result.data.url });
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Не удалось загрузить иконку.");
    } finally {
      setUploading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const base = `/api/dashboard/venues/${encodeURIComponent(venueId)}/categories`;
    const body = {
      name: name.trim(),
      iconKey: icon.iconKey,
      iconImageKey: icon.iconImageKey,
      ...(category ? {} : { position: "top" }),
    };
    try {
      const response = await fetch(category ? `${base}/${encodeURIComponent(category.id)}` : base, {
        method: category ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось сохранить раздел.");
      await onSaved(result.data.id);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Не удалось сохранить раздел.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.15em] text-faint uppercase">
            Настройки раздела
          </p>
          <h2 className="mt-1 truncate text-lg font-semibold text-fg">
            {category ? category.name : "Новый раздел"}
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Закрыть настройки раздела"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {error ? <Callout tone="danger">{error}</Callout> : null}

      <Field label="Название раздела">
        <TextInput
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={120}
          placeholder="Например, Завтраки"
          disabled={disabled}
          data-autofocus
        />
      </Field>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium text-fg">Иконка раздела</span>
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2 p-3">
          <span
            className={cx(
              "flex size-[50px] shrink-0 items-center justify-center rounded-lg border bg-canvas",
              icon.iconImageUrl ? "border-primary" : "border-line-strong",
            )}
          >
            {icon.iconImageUrl ? (
              <Image src={icon.iconImageUrl} alt="Своя иконка" width={50} height={50} unoptimized />
            ) : (
              <ImageUp aria-hidden="true" className="size-5 text-faint" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-fg">Своя иконка</p>
            <p className="text-xs text-muted">
              PNG, JPG или WebP, лучше с прозрачным фоном. Уменьшится до 50 × 50 px без обрезки.
            </p>
          </div>
          <div className="flex gap-2">
            <label
              className={cx(
                "inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-medium text-fg transition-colors hover:bg-raised",
                (disabled || uploading) && "pointer-events-none opacity-60",
              )}
            >
              <ImageUp aria-hidden="true" className="size-4" />
              {uploading ? "Загрузка…" : icon.iconImageUrl ? "Заменить" : "Загрузить"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif"
                disabled={disabled || uploading}
                aria-label="Своя иконка: выбрать файл"
                onChange={(event) => {
                  void uploadIcon(event.currentTarget.files?.[0]);
                  event.currentTarget.value = "";
                }}
                className="sr-only"
              />
            </label>
            {icon.iconImageUrl ? (
              <Button
                variant="ghost"
                disabled={disabled}
                onClick={() => setIcon({ iconKey: null, iconImageKey: null, iconImageUrl: null })}
              >
                <Trash2 aria-hidden="true" className="size-4" />
                Убрать
              </Button>
            ) : null}
          </div>
        </div>
        <p className="mt-1 text-xs text-muted">
          Или выберите готовый значок для раздела меню. Значки показаны в цветах выбранной темы: на
          светлой они тёмные, на тёмной светлые.
        </p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-icon-group="sections">
          {DRAWN_CATEGORY_ICON_KEYS.map((key) => {
            const { Icon, label } = MENU_CATEGORY_ICONS[key];
            const active = !icon.iconImageUrl && icon.iconKey === key;
            return (
              <button
                key={key}
                type="button"
                title={label}
                aria-label={`Иконка: ${label}`}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => setIcon({ iconKey: key, iconImageKey: null, iconImageUrl: null })}
                style={{ backgroundColor: theme.backgroundColor, color: theme.textColor }}
                className={cx(
                  "flex flex-col items-center justify-center gap-1.5 rounded-xl border px-1 py-2.5 text-center text-[11px] leading-tight transition-shadow disabled:opacity-50",
                  active ? "border-primary ring-2 ring-primary/50" : "border-line-strong",
                )}
              >
                <Icon aria-hidden="true" className="size-7" />
                <span className="line-clamp-2">{label}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted">Другие значки</p>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-8" data-icon-group="other">
          {OTHER_ICON_KEYS.map((key) => {
            const { Icon, label } = MENU_CATEGORY_ICONS[key];
            const active = !icon.iconImageUrl && icon.iconKey === key;
            return (
              <button
                key={key}
                type="button"
                title={label}
                aria-label={`Иконка: ${label}`}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => setIcon({ iconKey: key, iconImageKey: null, iconImageUrl: null })}
                style={{ backgroundColor: theme.backgroundColor, color: theme.textColor }}
                className={cx(
                  "flex aspect-square items-center justify-center rounded-xl border transition-shadow disabled:opacity-50",
                  active ? "border-primary ring-2 ring-primary/50" : "border-line-strong",
                )}
              >
                <Icon aria-hidden="true" className="size-5" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={pending}>
            Отмена
          </Button>
          <Button type="submit" variant="primary" disabled={disabled || uploading || !name.trim()}>
            {pending ? "Сохранение…" : category ? "Сохранить" : "Добавить раздел"}
          </Button>
        </div>
      </div>
    </form>
  );
}
