"use client";

import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  LoaderCircle,
  Mic,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import Image from "next/image";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Checkbox, Field, Select, Textarea, TextInput } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import type { ChefItemDto } from "@/lib/chef/types";
import { kopecksToRubles } from "@/lib/menu/money";
import { ALLERGENS } from "@/lib/menu/validation";

type WeightUnit = "G" | "ML" | "PCS";

type VariantDraft = {
  label: string;
  priceRubles: string;
  weightValue: string;
  weightUnit: WeightUnit;
};

type Draft = {
  name: string;
  category: string;
  description: string;
  composition: string;
  priceRubles: string;
  weightValue: string;
  weightUnit: WeightUnit;
  calories: string;
  proteins: string;
  fats: string;
  carbs: string;
  spiciness: number;
  allergens: string[];
  variants: VariantDraft[];
};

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

function rubles(kopecks: number | null): string {
  return kopecks === null ? "" : kopecksToRubles(kopecks).replace(".", ",");
}

function numOrEmpty(value: number | null): string {
  return value === null ? "" : String(value).replace(".", ",");
}

function toDraft(item: ChefItemDto, lastCategory: string): Draft {
  return {
    name: item.name,
    category: item.category || lastCategory,
    description: item.description,
    composition: item.composition,
    priceRubles: rubles(item.priceKopecks),
    weightValue: item.weightValue?.toString() ?? "",
    weightUnit: item.weightUnit ?? "G",
    calories: item.calories?.toString() ?? "",
    proteins: numOrEmpty(item.proteins),
    fats: numOrEmpty(item.fats),
    carbs: numOrEmpty(item.carbs),
    spiciness: item.spiciness,
    allergens: item.allergens,
    variants: item.variants.map((variant) => ({
      label: variant.label,
      priceRubles: rubles(variant.priceKopecks),
      weightValue: variant.weightValue?.toString() ?? "",
      weightUnit: variant.weightUnit ?? "G",
    })),
  };
}

function intOrNull(value: string, label: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) throw new Error(`Поле «${label}» должно быть целым числом.`);
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Поле «${label}» слишком большое.`);
  }
  return parsed;
}

function decimalOrNull(value: string, label: string): number | null {
  const trimmed = value.trim().replace(",", ".");
  if (!trimmed) return null;
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Поле «${label}» должно быть числом, например 12,5.`);
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`Поле «${label}» слишком большое.`);
  return parsed;
}

function buildPayload(itemId: string, draft: Draft) {
  const weightValue = intOrNull(draft.weightValue, "вес");
  const calories = intOrNull(draft.calories, "калории");
  const proteins = decimalOrNull(draft.proteins, "белки");
  const fats = decimalOrNull(draft.fats, "жиры");
  const carbs = decimalOrNull(draft.carbs, "углеводы");

  const variants = draft.variants.map((variant) => {
    const variantWeight = intOrNull(variant.weightValue, "вес размера");
    return {
      label: variant.label.trim(),
      priceRubles: variant.priceRubles.trim(),
      weightValue: variantWeight,
      weightUnit: variantWeight ? variant.weightUnit : null,
    };
  });

  return {
    itemId,
    name: draft.name.trim(),
    category: draft.category.trim(),
    description: draft.description.trim(),
    composition: draft.composition.trim(),
    priceRubles: draft.priceRubles.trim(),
    weightValue,
    weightUnit: weightValue ? draft.weightUnit : null,
    calories,
    proteins,
    fats,
    carbs,
    spiciness: draft.spiciness,
    allergens: draft.allergens,
    variants,
  };
}

type SaveStatus = "idle" | "saving" | "saved" | "error";

/** Сворачиваемая секция формы (аккордеон). */
function Section({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface-2/40">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <span className="text-sm font-semibold text-fg">{title}</span>
        <ChevronDown
          aria-hidden="true"
          className={`size-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? <div className="border-t border-line px-4 py-3">{children}</div> : null}
    </section>
  );
}

export type ItemFormHandle = {
  /** Сохраняет подпись (если есть изменения) и дожидается ответа сервера. */
  save: () => Promise<void>;
};

type ItemFormProps = {
  item: ChefItemDto;
  token: string;
  categories: string[];
  lastCategory: string;
  onCategoryChange: (category: string) => void;
  onSaved: (updated: ChefItemDto) => void;
};

const ItemForm = forwardRef<ItemFormHandle, ItemFormProps>(function ItemForm(
  { item, token, categories, lastCategory, onCategoryChange, onSaved },
  ref,
) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(item, lastCategory));
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [customAllergen, setCustomAllergen] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState("");

  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const customAllergens = draft.allergens.filter((entry) => !KNOWN_ALLERGEN_KEYS.has(entry));

  function update(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
    dirtyRef.current = true;
    setStatus("idle");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => flushRef.current(), 900);
  }

  async function flush() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    setStatus("saving");
    setErrorMsg("");

    let payload: ReturnType<typeof buildPayload>;
    try {
      payload = buildPayload(item.id, draftRef.current);
    } catch (buildError) {
      setStatus("error");
      setErrorMsg(buildError instanceof Error ? buildError.message : "Проверьте данные.");
      dirtyRef.current = true;
      return;
    }

    try {
      const response = await fetch(`/api/chef/${token}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Не удалось сохранить.");
      setStatus("saved");
      onSaved(result.data as ChefItemDto);
    } catch (saveError) {
      setStatus("error");
      setErrorMsg(saveError instanceof Error ? saveError.message : "Не удалось сохранить.");
      dirtyRef.current = true;
    }
  }

  useEffect(() => {
    flushRef.current = flush;
  });

  useImperativeHandle(ref, () => ({
    save: () => flushRef.current(),
  }));

  // Сброс таймера и сохранение при переключении на другое фото.
  useEffect(() => {
    return () => {
      if (dirtyRef.current) flushRef.current();
    };
  }, []);

  function toggleAllergen(key: string) {
    update({
      allergens: draft.allergens.includes(key)
        ? draft.allergens.filter((entry) => entry !== key)
        : [...draft.allergens, key],
    });
  }

  function addCustomAllergen() {
    const entry = customAllergen.trim().replace(/\s+/g, " ");
    if (!entry || draft.allergens.includes(entry)) {
      setCustomAllergen("");
      return;
    }
    update({ allergens: [...draft.allergens, entry] });
    setCustomAllergen("");
  }

  function selectCategory(value: string) {
    if (value === "__add__") {
      setAddingCategory(true);
      return;
    }
    update({ category: value });
    onCategoryChange(value);
  }

  function confirmAddCategory() {
    const entry = newCategory.trim();
    if (!entry) return;
    update({ category: entry });
    onCategoryChange(entry);
    setNewCategory("");
    setAddingCategory(false);
  }

  function updateVariant(index: number, patch: Partial<VariantDraft>) {
    update({
      variants: draft.variants.map((variant, position) =>
        position === index ? { ...variant, ...patch } : variant,
      ),
    });
  }

  const hasVariants = draft.variants.length > 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-fg">Раздел</span>
        {addingCategory ? (
          <div className="flex gap-2">
            <TextInput
              value={newCategory}
              onChange={(event) => setNewCategory(event.target.value)}
              placeholder="Название раздела"
              maxLength={120}
              autoComplete="off"
              className="min-w-0 flex-1"
            />
            <Button variant="primary" onClick={confirmAddCategory} disabled={!newCategory.trim()}>
              <Check aria-hidden="true" className="size-4" />
              Добавить
            </Button>
            <Button variant="ghost" onClick={() => setAddingCategory(false)}>
              <X aria-hidden="true" className="size-4" />
            </Button>
          </div>
        ) : (
          <Select value={draft.category} onChange={(event) => selectCategory(event.target.value)}>
            <option value="">— Выберите раздел —</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
            <option value="__add__">+ Новый раздел</option>
          </Select>
        )}
      </div>

      <Field
        label="Название"
        tip="Основное поле: пока оно не заполнено, фото считается не подписанным."
      >
        <TextInput
          value={draft.name}
          onChange={(event) => update({ name: event.target.value })}
          placeholder="Название блюда"
          maxLength={120}
          inputMode="text"
        />
      </Field>

      <Field label="Описание" hint="Состав, способ приготовления — до 4000 символов.">
        <Textarea
          value={draft.description}
          onChange={(event) => update({ description: event.target.value })}
          rows={3}
          maxLength={4000}
        />
      </Field>

      <Section title="Дополнительно">
        <h4 className="mb-3 text-xs font-semibold tracking-wide text-faint uppercase">
          Цена и вес
        </h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Цена, ₽">
            <TextInput
              inputMode="decimal"
              value={draft.priceRubles}
              onChange={(event) => update({ priceRubles: event.target.value })}
              placeholder="850"
            />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-fg">Вес или объём</span>
            <div className="flex gap-2">
              <TextInput
                inputMode="numeric"
                value={draft.weightValue}
                onChange={(event) => update({ weightValue: event.target.value })}
                placeholder="250"
                aria-label="Вес или объём"
                className="min-w-0 flex-1"
              />
              <Segmented
                label="Единица измерения"
                value={draft.weightUnit}
                options={UNIT_OPTIONS}
                onChange={(unit) => update({ weightUnit: unit })}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 mb-3 flex items-center justify-between">
          <h4 className="text-xs font-semibold tracking-wide text-faint uppercase">Размеры</h4>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              update({
                variants: [
                  ...draft.variants,
                  { label: "", priceRubles: "", weightValue: "", weightUnit: "G" },
                ],
              })
            }
          >
            <Plus aria-hidden="true" className="size-4" />
            Добавить размер
          </Button>
        </div>

        {!hasVariants ? (
          <p className="text-xs text-muted">
            Если у блюда несколько размеров (например, пицца 25 и 35 см), добавьте их здесь.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {draft.variants.map((variant, index) => (
              <div key={index} className="rounded-xl border border-line bg-surface p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Подпись, например «25 см»">
                    <TextInput
                      value={variant.label}
                      onChange={(event) => updateVariant(index, { label: event.target.value })}
                      maxLength={80}
                      placeholder="25 см"
                    />
                  </Field>
                  <Field label="Цена, ₽">
                    <TextInput
                      inputMode="decimal"
                      value={variant.priceRubles}
                      onChange={(event) =>
                        updateVariant(index, { priceRubles: event.target.value })
                      }
                      placeholder="650"
                    />
                  </Field>
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <span className="text-sm font-medium text-fg">Вес или объём</span>
                    <div className="flex gap-2">
                      <TextInput
                        inputMode="numeric"
                        value={variant.weightValue}
                        onChange={(event) =>
                          updateVariant(index, { weightValue: event.target.value })
                        }
                        placeholder="250"
                        aria-label={`Вес размера ${index + 1}`}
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
                  onClick={() =>
                    update({ variants: draft.variants.filter((_, position) => position !== index) })
                  }
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                  Удалить размер
                </Button>
              </div>
            ))}
          </div>
        )}
        <h4 className="mt-4 mb-3 text-xs font-semibold tracking-wide text-faint uppercase">
          Пищевая ценность
        </h4>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Калорийность, ккал">
            <TextInput
              inputMode="numeric"
              value={draft.calories}
              onChange={(event) => update({ calories: event.target.value })}
              placeholder="320"
            />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1.5 text-sm font-medium text-fg">
              <Flame aria-hidden="true" className="size-4 text-danger" />
              Острота
            </span>
            <Segmented
              label="Острота"
              value={String(draft.spiciness) as "0" | "1" | "2" | "3"}
              options={SPICINESS_OPTIONS}
              onChange={(value) => update({ spiciness: Number(value) })}
            />
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Белки, г">
            <TextInput
              inputMode="decimal"
              value={draft.proteins}
              onChange={(event) => update({ proteins: event.target.value })}
              placeholder="12,5"
            />
          </Field>
          <Field label="Жиры, г">
            <TextInput
              inputMode="decimal"
              value={draft.fats}
              onChange={(event) => update({ fats: event.target.value })}
              placeholder="8"
            />
          </Field>
          <Field label="Углеводы, г">
            <TextInput
              inputMode="decimal"
              value={draft.carbs}
              onChange={(event) => update({ carbs: event.target.value })}
              placeholder="30"
            />
          </Field>
        </div>
        <h4 className="mt-4 mb-3 text-xs font-semibold tracking-wide text-faint uppercase">
          Аллергены
        </h4>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
          {ALLERGENS.map(({ key, label }) => (
            <Checkbox
              key={key}
              label={label}
              checked={draft.allergens.includes(key)}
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
              className="min-w-0 flex-1"
            />
            <Button
              variant="secondary"
              onClick={addCustomAllergen}
              disabled={!customAllergen.trim()}
            >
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
        <div className="flex items-center gap-2 text-sm text-muted">
          {status === "saving" ? (
            <>
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Сохранение…
            </>
          ) : status === "saved" ? (
            <>
              <Check aria-hidden="true" className="size-4 text-ok" />
              <span className="text-ok">Сохранено</span>
            </>
          ) : status === "error" ? (
            <span className="text-danger">Ошибка сохранения</span>
          ) : (
            "Сохраняется автоматически"
          )}
        </div>
        <Button variant="primary" onClick={() => void flush()}>
          <Check aria-hidden="true" className="size-4" />
          Сохранить
        </Button>
      </div>

      {status === "error" && errorMsg ? <Callout tone="danger">{errorMsg}</Callout> : null}
    </div>
  );
});

export function ChefCaption({
  name,
  token,
  items: initialItems,
  converted = false,
}: {
  name: string;
  token: string;
  items: ChefItemDto[];
  converted?: boolean;
}) {
  const [list, setList] = useState<ChefItemDto[]>(initialItems);
  const [index, setIndex] = useState(0);
  const [lastCategory, setLastCategory] = useState("");

  const current = list[index];

  const categories = Array.from(
    new Set([...list.map((item) => item.category).filter(Boolean), lastCategory].filter(Boolean)),
  );

  const filledCount = list.filter((item) => item.filledAt).length;

  const onSaved = useCallback((updated: ChefItemDto) => {
    setList((currentList) =>
      currentList.map((entry) => (entry.id === updated.id ? updated : entry)),
    );
  }, []);

  const itemFormRef = useRef<ItemFormHandle>(null);

  async function saveCurrent() {
    await itemFormRef.current?.save();
  }

  async function goTo(nextIndex: number) {
    const clamped = Math.max(0, Math.min(list.length - 1, nextIndex));
    if (clamped === index) return;
    await saveCurrent();
    setIndex(clamped);
  }

  if (list.length === 0) {
    return (
      <main className="mx-auto w-full max-w-lg px-4 py-12 text-center">
        <p className="text-muted">В форме пока нет фотографий.</p>
      </main>
    );
  }

  if (converted) {
    return (
      <main className="mx-auto w-full max-w-lg px-4 py-16 text-center">
        <span className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-2xl bg-ok-soft text-ok">
          <Check aria-hidden="true" className="size-6" strokeWidth={1.7} />
        </span>
        <h1 className="text-xl font-semibold tracking-tight text-fg">{name}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Форма преобразована в меню. Правки через эту ссылку закрыты.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6">
      <header className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight text-fg">{name}</h1>
        <p className="mt-1 text-sm text-muted">
          Подпишите фотографии. Вводите текст или надиктуйте голосом — нажмите{" "}
          <Mic aria-hidden="true" className="inline size-3.5" /> на клавиатуре телефона.
        </p>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${list.length ? (filledCount / list.length) * 100 : 0}%` }}
            />
          </div>
          <span className="text-xs whitespace-nowrap text-muted">
            {filledCount} из {list.length}
          </span>
        </div>
      </header>

      <div className="flex flex-col gap-4">
        <div className="relative mx-auto aspect-square w-full max-w-[640px] overflow-hidden rounded-2xl border border-line bg-canvas">
          {current.imageUrl ? (
            <Image
              src={current.imageUrl}
              alt={current.name || "Фото блюда"}
              fill
              unoptimized
              referrerPolicy="no-referrer"
              sizes="(max-width: 640px) 100vw, 640px"
              className="object-contain"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-faint">Нет фото</div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => void goTo(index - 1)}
            disabled={index === 0}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Назад
          </Button>
          <span className="shrink-0 text-sm text-muted">
            Фото {index + 1} из {list.length}
          </span>
          <Button
            variant="primary"
            className="flex-1"
            onClick={() => void goTo(index + 1)}
            disabled={index === list.length - 1}
          >
            Дальше
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-2">
          {list.map((item, itemIndex) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void goTo(itemIndex)}
              aria-label={`Фото ${itemIndex + 1}`}
              className={`relative size-14 shrink-0 overflow-hidden rounded-lg border ${
                itemIndex === index ? "border-primary ring-2 ring-primary/40" : "border-line"
              }`}
            >
              {item.imageUrl ? (
                <Image
                  src={item.imageUrl}
                  alt=""
                  fill
                  unoptimized
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  sizes="56px"
                  className="object-cover"
                />
              ) : null}
              {item.filledAt ? (
                <span className="absolute right-0.5 bottom-0.5 inline-flex size-3.5 items-center justify-center rounded-full bg-ok text-[9px] text-white">
                  ✓
                </span>
              ) : null}
            </button>
          ))}
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <ItemForm
            ref={itemFormRef}
            key={current.id}
            item={current}
            token={token}
            categories={categories}
            lastCategory={lastCategory}
            onCategoryChange={setLastCategory}
            onSaved={onSaved}
          />
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-faint">
        Подписи сохраняются автоматически и попадают владельцу — в меню они не добавляются сами.
      </p>
    </main>
  );
}
