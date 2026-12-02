"use client";

import { useState } from "react";

import { Callout } from "@/components/ui/callout";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/field";
import { Hint } from "@/components/ui/hint";
import type { MenuOptions } from "@/lib/menu/options";

/** Какие необязательные поля карточки блюда включены у заведения. */
export function FieldOptions({
  venueId,
  options,
  locked,
  onChange,
}: {
  venueId: string;
  options: MenuOptions;
  locked: boolean;
  onChange: (options: MenuOptions) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function update(next: MenuOptions) {
    const previous = options;
    onChange(next);
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        `/api/dashboard/venues/${encodeURIComponent(venueId)}/menu-options`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(next),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось сохранить настройки полей.");
    } catch (updateError) {
      onChange(previous);
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Не удалось сохранить настройки полей.",
      );
    } finally {
      setPending(false);
    }
  }

  const disabled = locked || pending;
  return (
    <Card className="!p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-fg">
          Поля карточки блюда
          <Hint>
            Отключённое поле скрывается в карточке блюда и в меню для гостей. Уже введённые данные
            не удаляются — они вернутся, если поле включить снова.
          </Hint>
        </h2>
        {pending ? <span className="text-xs text-muted">Сохраняем…</span> : null}
      </div>
      <div className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-3">
        <Switch
          label="Аллергены"
          description="Список аллергенов и свои варианты"
          checked={options.allergens}
          disabled={disabled}
          onChange={(event) => void update({ ...options, allergens: event.target.checked })}
        />
        <Switch
          label="Калории"
          description="Калорийность одного блюда"
          checked={options.calories}
          disabled={disabled}
          onChange={(event) => void update({ ...options, calories: event.target.checked })}
        />
        <Switch
          label="КБЖУ для ПП-меню"
          description="Калории, белки, жиры и углеводы"
          checked={options.nutrition}
          disabled={disabled}
          onChange={(event) => void update({ ...options, nutrition: event.target.checked })}
        />
      </div>
      {error ? (
        <Callout tone="danger" className="mt-3">
          {error}
        </Callout>
      ) : null}
    </Card>
  );
}
