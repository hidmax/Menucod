"use client";

import { Check, CircleAlert, Flame, ImageUp, LoaderCircle, Plus, Trash2, X } from "lucide-react";
import Image from "next/image";
import { useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Checkbox, Field, Select, Switch, Textarea, TextInput } from "@/components/ui/field";
import { Hint } from "@/components/ui/hint";
import { ConfirmDialog } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { cx } from "@/lib/cx";
import { kopecksToRubles } from "@/lib/menu/money";
import type { MenuOptions } from "@/lib/menu/options";
import { ALLERGENS } from "@/lib/menu/validation";
import {
  formatWeightInput,
  MAX_DISH_WEIGHT_VALUES,
  MAX_VARIANT_WEIGHT_VALUES,
  parseWeightInput,
} from "@/lib/menu/weight-input";

import { decimalOrNull, formatBytes, intOrNull } from "./format";
import type { MenuCategory, MenuDish, WeightUnit } from "./types";

type PriceMode = "single" | "variants" | "none";

type VariantDraft = {
  id?: string;
  label: string;
  priceRubles: string;
  weightValue: string;
  weightUnit: WeightUnit;
};

type ImageChange = { action: "keep" } | { action: "remove" } | { action: "set"; key: string };

const UNIT_OPTIONS = [
  { value: "G", label: "г" },
  { value: "ML", label: "мл" },
  { value: "PCS", label: "шт" },
] as const;

const SPICINESS_OPTIONS = [
  { value: "0", label: "Нет" },
  { value: "1", label: "Слабая" },
  { value: "2", label: "Острая" },
  { value: "3", label: "Очень" },
] as const;

const KNOWN_ALLERGEN_KEYS = new Set<string>(ALLERGENS.map(({ key }) => key));

function Section({
  title,
  tip,
  children,
}: {
  title: string;
  tip?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface-2/40 p-4">
      <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-fg">
        {title}
        {tip ? <Hint>{tip}</Hint> : null}
      </h3>
      {children}
    </section>
  );
}

function rubles(value: number | null): string {
  return value === null ? "" : kopecksToRubles(value).replace(".", ",");
}

export function DishForm({
  venueId,
  dish,
  categories,
  defaultCategoryId,
  options,
  locked,
  onSaved,
  onDeleted,
  onCancel,
}: {
  venueId: string;
  dish: MenuDish | null;
  categories: MenuCategory[];
  defaultCategoryId: string | null;
  options: MenuOptions;
  locked: boolean;
  onSaved: (id: string, categoryId: string) => Promise<void>;
  onDeleted: (id: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(dish?.name ?? "");
  const [description, setDescription] = useState(dish?.description ?? "");
  const [categoryId, setCategoryId] = useState(
    dish?.categoryId ?? defaultCategoryId ?? categories[0]?.id ?? "",
  );
  const [spiciness, setSpiciness] = useState(dish?.spiciness ?? 0);
  const [calories, setCalories] = useState(dish?.calories?.toString() ?? "");
  const [proteins, setProteins] = useState(dish?.proteins?.toString().replace(".", ",") ?? "");
  const [fats, setFats] = useState(dish?.fats?.toString().replace(".", ",") ?? "");
  const [carbs, setCarbs] = useState(dish?.carbs?.toString().replace(".", ",") ?? "");
  const [allergens, setAllergens] = useState<string[]>(dish?.allergens ?? []);
  const [customAllergen, setCustomAllergen] = useState("");
  const [weightValue, setWeightValue] = useState(formatWeightInput(dish?.weightValues ?? []));
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(dish?.weightUnit ?? "G");
  const [priceMode, setPriceMode] = useState<PriceMode>(
    dish?.variants.length ? "variants" : dish && dish.basePriceKopecks === null ? "none" : "single",
  );
  const [basePriceRubles, setBasePriceRubles] = useState(rubles(dish?.basePriceKopecks ?? null));
  const [variants, setVariants] = useState<VariantDraft[]>(
    dish?.variants.map((variant) => ({
      id: variant.id,
      label: variant.label,
      priceRubles: rubles(variant.priceKopecks),
      weightValue: formatWeightInput(variant.weightValues),
      weightUnit: variant.weightUnit ?? "G",
    })) ?? [],
  );
  const [imageUrl, setImageUrl] = useState(dish?.imageUrl ?? null);
  const [imageMeta, setImageMeta] = useState<string | null>(null);
  const [imageChange, setImageChange] = useState<ImageChange>({ action: "keep" });
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const disabled = locked || pending;
  const showCalories = options.calories || options.nutrition;
  const customAllergens = allergens.filter((entry) => !KNOWN_ALLERGEN_KEYS.has(entry));

  function updateVariant(index: number, change: Partial<VariantDraft>) {
    setVariants((current) =>
      current.map((variant, position) =>
        position === index ? { ...variant, ...change } : variant,
      ),
    );
  }

  function setVariantsMode(enabled: boolean) {
    if (!enabled) {
      setPriceMode("single");
      return;
    }
    setPriceMode("variants");
    setVariants((current) =>
      current.length
        ? current
        : [
            {
              label: "",
              priceRubles: basePriceRubles,
              weightValue,
              weightUnit,
            },
          ],
    );
  }

  function toggleAllergen(key: string) {
    setAllergens((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  }

  function addCustomAllergen() {
    const entry = customAllergen.trim().replace(/\s+/g, " ");
    if (!entry) return;
    if (entry.length > 40) {
      setError("Название аллергена не длиннее 40 символов.");
      return;
    }
    const exists = allergens.some(
      (item) => item.toLocaleLowerCase("ru-RU") === entry.toLocaleLowerCase("ru-RU"),
    );
    if (!exists) setAllergens((current) => [...current, entry]);
    setCustomAllergen("");
    setError("");
  }

  async function uploadPhoto(file?: File) {
    if (!file) return;
    setUploading(true);
    setError("");
    const form = new FormData();
    form.set("venueId", venueId);
    form.set("preset", "dish");
    form.set("file", file);
    try {
      const response = await fetch("/api/uploads", { method: "POST", body: form });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось загрузить фото.");
      setImageUrl(result.data.url);
      setImageMeta(
        `${result.data.width} × ${result.data.height} px · ${formatBytes(result.data.bytes)}`,
      );
      setImageChange({ action: "set", key: result.data.key });
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Не удалось загрузить фото.");
    } finally {
      setUploading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const proteinsValue = options.nutrition ? decimalOrNull(proteins) : (dish?.proteins ?? null);
    const fatsValue = options.nutrition ? decimalOrNull(fats) : (dish?.fats ?? null);
    const carbsValue = options.nutrition ? decimalOrNull(carbs) : (dish?.carbs ?? null);
    if (proteinsValue === "invalid" || fatsValue === "invalid" || carbsValue === "invalid") {
      setError("Белки, жиры и углеводы — числа в граммах, например 12,5.");
      return;
    }

    const mainWeight =
      priceMode === "variants"
        ? { ok: true as const, values: [] as number[] }
        : parseWeightInput(weightValue, MAX_DISH_WEIGHT_VALUES);
    if (!mainWeight.ok) {
      setError(mainWeight.error);
      return;
    }
    const variantWeights: number[][] = [];
    for (const [index, variant] of (priceMode === "variants" ? variants : []).entries()) {
      const parsed = parseWeightInput(variant.weightValue, MAX_VARIANT_WEIGHT_VALUES);
      if (!parsed.ok) {
        setError(`Размер ${index + 1}: ${parsed.error}`);
        return;
      }
      variantWeights.push(parsed.values);
    }

    setPending(true);
    const payload = {
      name,
      description: description.trim() || null,
      categoryId,
      spiciness,
      calories: showCalories ? intOrNull(calories) : (dish?.calories ?? null),
      proteins: proteinsValue,
      fats: fatsValue,
      carbs: carbsValue,
      allergens: options.allergens ? allergens : (dish?.allergens ?? []),
      weightValues: mainWeight.values,
      weightUnit: mainWeight.values.length ? weightUnit : null,
      priceMode,
      basePriceRubles: priceMode === "single" ? basePriceRubles.trim() : "",
      variants:
        priceMode === "variants"
          ? variants.map((variant, index) => ({
              id: variant.id,
              label: variant.label,
              priceRubles: variant.priceRubles.trim(),
              weightValues: variantWeights[index] ?? [],
              weightUnit: (variantWeights[index] ?? []).length ? variant.weightUnit : null,
            }))
          : [],
      image: imageChange,
    };

    try {
      const response = await fetch(
        dish
          ? `/api/dashboard/venues/${encodeURIComponent(venueId)}/dishes/${encodeURIComponent(dish.id)}`
          : `/api/dashboard/venues/${encodeURIComponent(venueId)}/dishes`,
        {
          method: dish ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось сохранить блюдо.");
      setSuccess("Блюдо сохранено.");
      setImageChange({ action: "keep" });
      if (priceMode === "variants") {
        const savedVariants: { id: string }[] = result.data.variants;
        setVariants((current) =>
          current.map((variant, index) => ({ ...variant, id: savedVariants[index]?.id })),
        );
      }
      await onSaved(result.data.id, result.data.categoryId);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Не удалось сохранить блюдо.");
    } finally {
      setPending(false);
    }
  }

  async function deleteDish() {
    if (!dish) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        `/api/dashboard/venues/${encodeURIComponent(venueId)}/dishes/${encodeURIComponent(dish.id)}`,
        { method: "DELETE" },
      );
      const result = response.status === 204 ? null : await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось удалить блюдо.");
      onDeleted(dish.id);
    } catch (deleteError) {
      setConfirmDelete(false);
      setError(deleteError instanceof Error ? deleteError.message : "Не удалось удалить блюдо.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-[0.15em] text-faint uppercase">
            Карточка блюда
          </p>
          <h2 className="mt-1 truncate text-lg font-semibold text-fg">
            {dish ? dish.name : "Новое блюдо"}
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Закрыть карточку"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {success ? <Callout tone="ok">{success}</Callout> : null}

      <Field label="Название">
        <TextInput
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={120}
          disabled={disabled}
        />
      </Field>

      <Section
        title="Фото блюда"
        tip="Фото показывается в меню на всю ширину экрана, без обрезки по бокам."
      >
        <div className="flex gap-4">
          <div className="relative flex aspect-square w-28 shrink-0 items-center justify-center self-start overflow-hidden rounded-lg border border-line bg-canvas sm:w-36">
            {imageUrl ? (
              <Image
                src={imageUrl}
                alt={`Фото: ${name || "блюдо"}`}
                fill
                unoptimized
                sizes="144px"
                className="object-cover"
              />
            ) : (
              <ImageUp aria-hidden="true" className="size-6 text-faint" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-warn">Рекомендуем 1200 × 1200 px</p>
            <ul className="mt-1 flex flex-col gap-1 text-xs leading-5 text-muted">
              <li>
                Квадратное фото 1:1 (1200 × 1200 px), готовый файл — до 2 МБ. Неквадратное обрежется
                по центру вдоль длинной стороны.
              </li>
              <li>JPG, PNG, WebP или HEIC с iPhone, исходник до 10 МБ.</li>
              <li>
                Сохраняется в WebP с качеством 82% — итоговый вес обычно 150–350 КБ. Лишнее по краям
                обрезается по центру.
              </li>
            </ul>
            {imageMeta ? <p className="mt-2 text-xs text-ok">Загружено: {imageMeta}</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <label
                className={cx(
                  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface-2 px-3 text-xs font-medium text-fg transition-colors hover:bg-raised",
                  (disabled || uploading) && "pointer-events-none opacity-50",
                )}
              >
                <ImageUp aria-hidden="true" className="size-4" />
                {uploading ? "Загружаем…" : imageUrl ? "Заменить фото" : "Выбрать фото"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
                  disabled={disabled || uploading}
                  aria-label="Фото блюда: выбрать файл"
                  onChange={(event) => {
                    void uploadPhoto(event.currentTarget.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                  className="sr-only"
                />
              </label>
              {imageUrl ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={disabled || uploading}
                  onClick={() => {
                    setImageUrl(null);
                    setImageMeta(null);
                    setImageChange({ action: "remove" });
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                  Удалить фото
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </Section>

      <Field label="Описание" hint="Состав, способ приготовления — до 4000 символов.">
        <Textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={3}
          maxLength={4000}
          disabled={disabled}
        />
      </Field>

      <Section
        title="Цена и вес"
        tip="Цена вводится в рублях, например 850 или 850,50. Вес можно не указывать."
      >
        {priceMode === "single" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Цена, ₽">
              <TextInput
                inputMode="decimal"
                value={basePriceRubles}
                onChange={(event) => setBasePriceRubles(event.target.value)}
                placeholder="Например, 850"
                disabled={disabled}
              />
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-fg">Вес или объём</span>
              <div className="flex gap-2">
                <TextInput
                  inputMode="decimal"
                  value={weightValue}
                  onChange={(event) => setWeightValue(event.target.value)}
                  placeholder="500 / 300 / 200"
                  aria-label="Вес или объём"
                  disabled={disabled}
                  className="min-w-0 flex-1"
                />
                <Segmented
                  label="Единица измерения"
                  value={weightUnit}
                  options={UNIT_OPTIONS}
                  onChange={setWeightUnit}
                />
              </div>
              <span className="text-xs text-muted">
                Несколько значений через слэш, до 5, например 500 / 300 / 200. Дробные — через
                запятую.
              </span>
            </div>
          </div>
        ) : null}

        {priceMode === "variants" ? (
          <div className="flex flex-col gap-3">
            {variants.map((variant, index) => (
              <div key={index} className="rounded-xl border border-line bg-surface p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Подпись, например «25 см»">
                    <TextInput
                      value={variant.label}
                      onChange={(event) => updateVariant(index, { label: event.target.value })}
                      maxLength={80}
                      disabled={disabled}
                    />
                  </Field>
                  <Field label="Цена, ₽">
                    <TextInput
                      inputMode="decimal"
                      value={variant.priceRubles}
                      onChange={(event) =>
                        updateVariant(index, { priceRubles: event.target.value })
                      }
                      placeholder="850"
                      disabled={disabled}
                    />
                  </Field>
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <span className="text-sm font-medium text-fg">Вес или объём</span>
                    <div className="flex gap-2">
                      <TextInput
                        inputMode="decimal"
                        value={variant.weightValue}
                        onChange={(event) =>
                          updateVariant(index, { weightValue: event.target.value })
                        }
                        placeholder="250"
                        aria-label={`Вес размера ${index + 1}`}
                        disabled={disabled}
                        className="min-w-0 flex-1"
                      />
                      <Segmented
                        label={`Единица измерения размера ${index + 1}`}
                        value={variant.weightUnit}
                        options={UNIT_OPTIONS}
                        onChange={(unit) => updateVariant(index, { weightUnit: unit })}
                      />
                    </div>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2 text-danger hover:text-danger"
                  disabled={disabled || variants.length === 1}
                  onClick={() =>
                    setVariants((current) => current.filter((_, position) => position !== index))
                  }
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                  Удалить размер
                </Button>
              </div>
            ))}
            <Button
              disabled={disabled || variants.length >= 30}
              onClick={() =>
                setVariants((current) => [
                  ...current,
                  { label: "", priceRubles: "", weightValue: "", weightUnit: "G" },
                ])
              }
            >
              <Plus aria-hidden="true" className="size-4" />
              Добавить размер
            </Button>
          </div>
        ) : null}

        {priceMode === "none" ? (
          <Callout tone="warn" title="Цена не указана">
            Блюдо отмечается в списке оранжевым маркером «Без цены», а гости увидят «Уточняйте у
            официанта» и не смогут добавить его в «Мой выбор».
          </Callout>
        ) : null}

        <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
          <Switch
            label="Несколько размеров"
            description="У каждого размера своя цена и вес, например 25 см и 35 см."
            checked={priceMode === "variants"}
            disabled={disabled || priceMode === "none"}
            onChange={(event) => setVariantsMode(event.target.checked)}
          />
          <Switch
            label="Цена не указана"
            description="Уточните у официанта. Блюдо будет отмечено в списке как «Без цены»."
            checked={priceMode === "none"}
            disabled={disabled}
            onChange={(event) => setPriceMode(event.target.checked ? "none" : "single")}
          />
        </div>
      </Section>

      {showCalories ? (
        <Field label="Калорийность, ккал" hint="На одну порцию.">
          <TextInput
            type="number"
            min={0}
            step={1}
            value={calories}
            onChange={(event) => setCalories(event.target.value)}
            disabled={disabled}
          />
        </Field>
      ) : null}

      {options.nutrition ? (
        <Section
          title="Белки, жиры, углеводы"
          tip="Для ПП-меню. Граммы на одну порцию, до сотых: 12,5. Калории — в поле выше."
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Белки, г">
              <TextInput
                inputMode="decimal"
                value={proteins}
                onChange={(event) => setProteins(event.target.value)}
                placeholder="0"
                disabled={disabled}
              />
            </Field>
            <Field label="Жиры, г">
              <TextInput
                inputMode="decimal"
                value={fats}
                onChange={(event) => setFats(event.target.value)}
                placeholder="0"
                disabled={disabled}
              />
            </Field>
            <Field label="Углеводы, г">
              <TextInput
                inputMode="decimal"
                value={carbs}
                onChange={(event) => setCarbs(event.target.value)}
                placeholder="0"
                disabled={disabled}
              />
            </Field>
          </div>
        </Section>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-sm font-medium text-fg">
          <Flame aria-hidden="true" className="size-4 text-danger" />
          Острота
        </span>
        <Segmented
          label="Острота"
          value={String(spiciness) as "0" | "1" | "2" | "3"}
          options={SPICINESS_OPTIONS}
          onChange={(value) => setSpiciness(Number(value))}
          className="self-start"
        />
      </div>

      {options.allergens ? (
        <Section
          title="Аллергены"
          tip="Отметьте аллергены из списка или впишите свой вариант — например, специфический продукт."
        >
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
            {ALLERGENS.map(({ key, label }) => (
              <Checkbox
                key={key}
                label={label}
                checked={allergens.includes(key)}
                disabled={disabled}
                onChange={() => toggleAllergen(key)}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
            <span className="text-sm font-medium text-fg">Свой вариант</span>
            <div className="flex gap-2">
              <TextInput
                value={customAllergen}
                onChange={(event) => setCustomAllergen(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addCustomAllergen();
                  }
                }}
                maxLength={40}
                placeholder="Например, кориандр"
                aria-label="Свой аллерген"
                disabled={disabled}
                className="min-w-0 flex-1"
              />
              <Button disabled={disabled || !customAllergen.trim()} onClick={addCustomAllergen}>
                <Plus aria-hidden="true" className="size-4" />
                Добавить
              </Button>
            </div>
            {customAllergens.length ? (
              <ul className="flex flex-wrap gap-2">
                {customAllergens.map((entry) => (
                  <li
                    key={entry}
                    className="inline-flex items-center gap-1 rounded-full border border-warn/40 bg-warn-soft py-1 pr-1 pl-3 text-xs font-medium text-warn"
                  >
                    {entry}
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`Убрать аллерген ${entry}`}
                      onClick={() => toggleAllergen(entry)}
                      className="inline-flex size-5 items-center justify-center rounded-full hover:bg-warn/25"
                    >
                      <X aria-hidden="true" className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Field label="Раздел меню" tip="Блюдо можно также перетащить на нужный раздел слева.">
        <Select
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          required
          disabled={disabled || categories.length === 0}
        >
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </Select>
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <div>
          {dish ? (
            <Button
              variant="danger"
              disabled={disabled || uploading}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 aria-hidden="true" className="size-4" />
              Удалить
            </Button>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Отмена
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={disabled || uploading || !name.trim() || categories.length === 0}
          >
            {pending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Check aria-hidden="true" className="size-4" />
            )}
            Сохранить
          </Button>
        </div>
      </div>
      {priceMode === "none" ? (
        <p className="flex items-center gap-1.5 text-xs text-warn">
          <CircleAlert aria-hidden="true" className="size-3.5" />
          Блюдо будет сохранено без цены.
        </p>
      ) : null}

      {confirmDelete && dish ? (
        <ConfirmDialog
          title="Удалить блюдо?"
          message={`Блюдо «${dish.name}» исчезнет из меню и конструктора.`}
          confirmLabel="Удалить"
          pending={pending}
          onConfirm={() => void deleteDish()}
          onCancel={() => setConfirmDelete(false)}
        />
      ) : null}
    </form>
  );
}
