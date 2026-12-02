"use client";

import { ExternalLink, ImageUp, Trash2, TriangleAlert } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";

import { Button, buttonClass } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Select, Textarea, TextInput } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { FieldOptions } from "@/components/dashboard/menu-builder/field-options";
import { LiveMenuPreview } from "@/components/menu/live-menu-preview";
import { DRAWN_CATEGORY_ICON_KEYS, MENU_CATEGORY_ICONS } from "@/components/menu/menu-icons";
import { cx } from "@/lib/cx";
import type { PublicMenuViewProps } from "@/lib/menu/public-types";
import {
  formatContrastRatio,
  MENU_FONT_OPTIONS,
  MENU_THEME_PRESETS,
  type MenuColorMode,
  wcagContrastRatio,
} from "@/lib/menu/theme";

type OrganizationOption = { id: string; name: string };
type BannerMode = "image" | "logo";
type ImagePreset = "logo" | "header";

type VenueTheme = {
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  colorMode: MenuColorMode;
  customColors: { backgroundColor: string; textColor: string; accentColor: string } | null;
  fontKey: (typeof MENU_FONT_OPTIONS)[number]["key"];
  cardDisplay: "photo" | "compact";
  bannerMode: BannerMode;
  logoKey: string | null;
  coverKey: string | null;
  logoUrl: string | null;
  coverUrl: string | null;
};

type VenueContacts = {
  address: string;
  phone: string;
  workingHours: string;
  wifiSsid: string;
  wifiPassword: string;
  telegram: string;
  vk: string;
  whatsapp: string;
  yandexMaps: string;
  twoGis: string;
  about: string;
};

type VenueSettingsFormProps = {
  venueId: string;
  initial: {
    name: string;
    slug: string;
    organizationId: string;
    theme: VenueTheme;
    contacts: VenueContacts;
  };
  organizations: OrganizationOption[];
  preview: Omit<PublicMenuViewProps, "preview">;
  /** Меню заблокировано из-за подписки: поля карточки блюда менять нельзя. */
  menuLocked: boolean;
};

type UploadedImage = { key: string | null; url: string | null; meta: string | null };

const BANNER_MODES = [
  { value: "image", label: "Готовые картинки" },
  { value: "logo", label: "Логотип на фоне" },
] as const;

const IMAGE_GUIDES: Record<
  ImagePreset,
  { title: string; size: string; notes: string[]; boxClass: string }
> = {
  header: {
    title: "Главный баннер",
    size: "960 × 1200 px",
    notes: [
      "Вертикальный, пропорция 4:5. Занимает 60% высоты экрана при открытии меню.",
      "JPG, PNG, WebP или HEIC до 10 МБ, минимум 540 × 675 px. Готовый WebP — до 2 МБ, 960 × 1200 px; лишнее по краям обрезается по центру.",
    ],
    boxClass: "aspect-[4/5] w-28",
  },
  logo: {
    title: "Логотип",
    size: "до 1024 × 512 px",
    notes: [
      "PNG с прозрачным фоном. Вписывается целиком, без обрезки и полей.",
      "Используется в режиме «Логотип на фоне»: на главном баннере логотип занимает до 40% высоты.",
    ],
    boxClass: "h-28 w-full",
  },
};

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} КБ`
    : `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function VenueSettingsForm({
  venueId,
  initial,
  organizations,
  preview,
  menuLocked,
}: VenueSettingsFormProps) {
  const [menuOptions, setMenuOptions] = useState(preview.options);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState<ImagePreset | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [venueName, setVenueName] = useState(initial.name);
  const [slug, setSlug] = useState(initial.slug);
  const [bannerMode, setBannerMode] = useState<BannerMode>(initial.theme.bannerMode);
  const [images, setImages] = useState<Record<ImagePreset, UploadedImage>>({
    logo: { key: initial.theme.logoKey, url: initial.theme.logoUrl, meta: null },
    header: { key: initial.theme.coverKey, url: initial.theme.coverUrl, meta: null },
  });
  const [colorMode, setColorMode] = useState<MenuColorMode>(initial.theme.colorMode);
  const [custom, setCustom] = useState(
    initial.theme.customColors ?? {
      backgroundColor: initial.theme.backgroundColor,
      textColor: initial.theme.textColor,
      accentColor: initial.theme.accentColor,
    },
  );
  const { backgroundColor, textColor, accentColor } =
    colorMode === "custom" ? custom : MENU_THEME_PRESETS[colorMode];
  const [fontKey, setFontKey] = useState(initial.theme.fontKey);

  const contrastChecks = [
    {
      label: "Текст на фоне",
      ratio: wcagContrastRatio(backgroundColor, textColor),
    },
    {
      label: "Акцент на фоне",
      ratio: wcagContrastRatio(backgroundColor, accentColor),
    },
    {
      label: "Текст кнопок на акценте",
      ratio: Math.max(
        wcagContrastRatio("#FFFFFF", accentColor) ?? 0,
        wcagContrastRatio("#1A120C", accentColor) ?? 0,
      ),
    },
  ];
  const font = MENU_FONT_OPTIONS.find(({ key }) => key === fontKey) ?? MENU_FONT_OPTIONS[0];

  const liveTheme = {
    ...preview.theme,
    colorMode,
    backgroundColor,
    textColor,
    accentColor,
    fontKey,
    bannerMode,
    logoUrl: images.logo.url,
    coverUrl: images.header.url,
  };

  async function uploadImage(preset: ImagePreset, file?: File) {
    if (!file) return;
    setUploading(preset);
    setError("");
    const formData = new FormData();
    formData.set("venueId", venueId);
    formData.set("preset", preset);
    formData.set("file", file);

    try {
      const response = await fetch("/api/uploads", { method: "POST", body: formData });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setError(result?.error ?? "Не удалось загрузить изображение.");
        return;
      }
      setImages((current) => ({
        ...current,
        [preset]: {
          key: result.data.key,
          url: result.data.url,
          meta: `${result.data.width} × ${result.data.height} px · ${formatBytes(result.data.bytes)}`,
        },
      }));
    } catch {
      setError("Не удалось связаться с сервером загрузки.");
    } finally {
      setUploading(null);
    }
  }

  function handleImageInput(preset: ImagePreset) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      void uploadImage(preset, event.currentTarget.files?.[0]);
      event.currentTarget.value = "";
    };
  }

  function removeImage(preset: ImagePreset) {
    setImages((current) => ({ ...current, [preset]: { key: null, url: null, meta: null } }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) return;
    setPending(true);
    setError("");
    setSuccess("");
    const formData = new FormData(event.currentTarget);

    try {
      const response = await fetch(`/api/dashboard/venues/${encodeURIComponent(venueId)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: String(formData.get("name") ?? ""),
          slug: String(formData.get("slug") ?? ""),
          organizationId: String(formData.get("organizationId") ?? ""),
          theme: {
            colorMode,
            customColors: custom,
            backgroundColor,
            textColor,
            accentColor,
            fontKey,
            cardDisplay: initial.theme.cardDisplay,
            bannerMode,
            logoKey: images.logo.key,
            coverKey: images.header.key,
          },
          contacts: {
            address: String(formData.get("address") ?? ""),
            phone: String(formData.get("phone") ?? ""),
            workingHours: String(formData.get("workingHours") ?? ""),
            wifiSsid: String(formData.get("wifiSsid") ?? ""),
            wifiPassword: String(formData.get("wifiPassword") ?? ""),
            telegram: String(formData.get("telegram") ?? ""),
            vk: String(formData.get("vk") ?? ""),
            whatsapp: String(formData.get("whatsapp") ?? ""),
            yandexMaps: String(formData.get("yandexMaps") ?? ""),
            twoGis: String(formData.get("twoGis") ?? ""),
            about: String(formData.get("about") ?? ""),
          },
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setError(result?.error ?? "Не удалось сохранить настройки.");
        return;
      }
      setSuccess("Настройки сохранены.");
      router.refresh();
    } catch {
      setError("Не удалось связаться с сервером.");
    } finally {
      setPending(false);
    }
  }

  async function archiveVenue() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/dashboard/venues/${encodeURIComponent(venueId)}`, {
        method: "DELETE",
      });
      const result = response.status === 204 ? null : await response.json().catch(() => null);
      if (!response.ok) {
        setConfirmArchive(false);
        setError(result?.error ?? "Не удалось архивировать заведение.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setConfirmArchive(false);
      setError("Не удалось связаться с сервером.");
    } finally {
      setPending(false);
    }
  }

  const logoMode = bannerMode === "logo";

  return (
    <form
      onSubmit={submit}
      className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px] xl:items-start"
    >
      <div className="flex min-w-0 flex-col gap-6">
        {error ? <Callout tone="danger">{error}</Callout> : null}
        {success ? <Callout tone="ok">{success}</Callout> : null}

        <Card>
          <CardHeader title="Основное" description="Название, адрес меню и организация." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Название заведения">
              <TextInput
                name="name"
                value={venueName}
                onChange={(event) => setVenueName(event.target.value)}
                required
                minLength={2}
                maxLength={120}
              />
            </Field>
            <Field label="Организация">
              <Select name="organizationId" defaultValue={initial.organizationId} required>
                {organizations.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Адрес меню (slug)"
              className="sm:col-span-2"
              tip="Этот адрес напечатан на QR-кодах. При смене старый адрес продолжит работать и будет перенаправлять на новый."
              hint="При смене прежний адрес автоматически останется 301-алиасом."
            >
              <span className="flex overflow-hidden rounded-xl border border-line-strong bg-surface-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30">
                <span className="flex items-center border-r border-line-strong px-3 text-sm text-muted">
                  /r/
                </span>
                <input
                  name="slug"
                  value={slug}
                  onChange={(event) => setSlug(event.target.value.toLowerCase())}
                  required
                  maxLength={48}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-fg outline-none"
                />
              </span>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Форма заполнения меню"
            description="Отдельный инструмент: шеф-повар подписывает фотографии блюд по ссылке, не скачивая их. Подписи хранятся отдельно от меню."
          />
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/chef?venueId=${encodeURIComponent(venueId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "primary" })}
            >
              <ExternalLink aria-hidden="true" className="size-4" />
              Открыть форму заполнения
            </a>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Баннер и логотип"
            description="Картинка главного экрана меню и логотип."
          />
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-fg">Режим баннера</p>
            <Segmented
              label="Режим баннера"
              value={bannerMode}
              options={BANNER_MODES}
              onChange={setBannerMode}
            />
            <p className="text-xs text-muted">
              {logoMode
                ? "Баннер служит фоном, поверх него показывается логотип. Загрузите PNG с прозрачным фоном."
                : "Баннер показывается целиком как готовая картинка — например, с логотипом, нарисованным прямо на фото."}
            </p>
            {logoMode && !images.logo.url ? (
              <Callout tone="warn" title="Логотип не загружен">
                Пока его нет, баннер показывается как обычная картинка.
              </Callout>
            ) : null}
          </div>
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <ImageUploadCard
              preset="header"
              image={images.header}
              uploading={uploading === "header"}
              onChange={handleImageInput("header")}
              onRemove={() => removeImage("header")}
            />
            <ImageUploadCard
              preset="logo"
              image={images.logo}
              uploading={uploading === "logo"}
              dimmed={!logoMode}
              checker
              onChange={handleImageInput("logo")}
              onRemove={() => removeImage("logo")}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Цвета и шрифт" description="Фон, текст и фирменный акцент меню." />
          <div className="mb-4 flex flex-col gap-2">
            <span className="text-sm font-medium text-fg">Тема меню</span>
            <Segmented<MenuColorMode>
              label="Тема меню"
              value={colorMode}
              onChange={setColorMode}
              options={[
                { value: "light", label: "Светлая" },
                { value: "dark", label: "Тёмная" },
                { value: "custom", label: "Свои цвета" },
              ]}
              className="self-start"
            />
            <p className="text-xs text-muted">
              {colorMode === "custom"
                ? "Настройте фон, текст и акцент сами — они сохранятся как ваша тема."
                : "Готовая тема с фиксированными цветами. Чтобы подобрать свои, выберите «Свои цвета»: ваши цвета не потеряются при переключении."}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <ColorField
              name="backgroundColor"
              label="Фон"
              value={backgroundColor}
              locked={colorMode !== "custom"}
              onChange={(value) => setCustom((current) => ({ ...current, backgroundColor: value }))}
            />
            <ColorField
              name="textColor"
              label="Текст"
              value={textColor}
              locked={colorMode !== "custom"}
              onChange={(value) => setCustom((current) => ({ ...current, textColor: value }))}
            />
            <ColorField
              name="accentColor"
              label="Акцент"
              value={accentColor}
              locked={colorMode !== "custom"}
              onChange={(value) => setCustom((current) => ({ ...current, accentColor: value }))}
            />
          </div>{" "}
          <ul className="mt-4 grid gap-2 sm:grid-cols-3">
            {contrastChecks.map(({ label, ratio }) => {
              const critical = ratio !== null && ratio < 3;
              const weak = ratio !== null && ratio < 4.5;
              return (
                <li
                  key={label}
                  className={cx(
                    "flex items-center gap-2 rounded-xl border px-3 py-2 text-xs",
                    critical
                      ? "border-danger/40 bg-danger-soft text-danger"
                      : weak
                        ? "border-warn/40 bg-warn-soft text-warn"
                        : "border-line bg-surface-2 text-muted",
                  )}
                >
                  {weak ? <TriangleAlert aria-hidden="true" className="size-4 shrink-0" /> : null}
                  <span className="min-w-0">
                    {label}: <strong className="text-fg">{formatContrastRatio(ratio)}</strong>
                    {weak ? " — ниже рекомендуемых 4.5:1" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex flex-col gap-2">
            <span className="text-sm font-medium text-fg">Значки разделов в этой теме</span>
            <div
              className="flex flex-wrap gap-x-3 gap-y-2 rounded-xl border border-line-strong px-4 py-3"
              style={{ backgroundColor, color: textColor }}
              data-icon-preview={colorMode}
            >
              {DRAWN_CATEGORY_ICON_KEYS.map((key) => {
                const { Icon, label } = MENU_CATEGORY_ICONS[key];
                return (
                  <span key={key} title={label} className="inline-flex">
                    <Icon aria-hidden="true" className="size-7" />
                  </span>
                );
              })}
            </div>
            <p className="text-xs text-muted">
              Готовые значки подстраиваются под тему: на светлой они тёмные, на тёмной светлые.
              Выбрать значок можно в настройках каждого раздела.
            </p>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field
              label="Шрифт меню"
              hint="Все шрифты хранятся на нашем сервере: внешние запросы не выполняются."
            >
              <Select
                value={fontKey}
                onChange={(event) => setFontKey(event.target.value as typeof fontKey)}
              >
                {MENU_FONT_OPTIONS.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <div
              className="flex items-center rounded-xl border border-line px-4 py-3"
              style={{ background: backgroundColor, color: textColor }}
            >
              <div>
                <p className="text-xl leading-tight" style={{ fontFamily: font.displayFamily }}>
                  Цезарь с курицей
                </p>
                <p className="mt-0.5 text-sm" style={{ fontFamily: font.family }}>
                  <span style={{ color: accentColor }}>450 ₽</span> · 250 г
                </p>
              </div>
            </div>
          </div>
        </Card>

        <FieldOptions
          venueId={venueId}
          options={menuOptions}
          locked={menuLocked}
          onChange={setMenuOptions}
        />

        <Card>
          <CardHeader
            title="Контакты и информация для гостей"
            description="Показываются в меню в разделе «О заведении». Пароль Wi-Fi не попадает в журнал аудита."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <ContactField name="address" label="Адрес" defaultValue={initial.contacts.address} />
            <ContactField
              name="phone"
              label="Телефон"
              type="tel"
              defaultValue={initial.contacts.phone}
              placeholder="+7 (900) 000-00-00"
            />
            <ContactField
              name="workingHours"
              label="Часы работы"
              defaultValue={initial.contacts.workingHours}
              placeholder="Ежедневно 10:00 — 23:00"
            />
            <ContactField
              name="wifiSsid"
              label="Wi-Fi: название сети"
              defaultValue={initial.contacts.wifiSsid}
            />
            <ContactField
              name="wifiPassword"
              label="Wi-Fi: пароль"
              defaultValue={initial.contacts.wifiPassword}
            />
            <ContactField
              name="telegram"
              label="Telegram"
              defaultValue={initial.contacts.telegram}
              placeholder="https://t.me/…"
            />
            <ContactField
              name="vk"
              label="VK"
              defaultValue={initial.contacts.vk}
              placeholder="https://vk.com/…"
            />
            <ContactField
              name="whatsapp"
              label="WhatsApp"
              defaultValue={initial.contacts.whatsapp}
              placeholder="https://wa.me/…"
            />
            <ContactField
              name="yandexMaps"
              label="Яндекс Карты"
              defaultValue={initial.contacts.yandexMaps}
            />
            <ContactField name="twoGis" label="2ГИС" defaultValue={initial.contacts.twoGis} />
            <AboutField defaultValue={initial.contacts.about} />
          </div>
        </Card>

        <div className="sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-canvas/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:bg-surface/95">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={pending || Boolean(uploading)}
          >
            {pending ? "Сохранение…" : uploading ? "Идёт загрузка…" : "Сохранить настройки"}
          </Button>
          <Button
            variant="danger"
            disabled={pending || Boolean(uploading)}
            onClick={() => setConfirmArchive(true)}
          >
            <Trash2 aria-hidden="true" className="size-4" />
            Архивировать заведение
          </Button>
        </div>
      </div>

      <LiveMenuPreview
        venue={{ ...preview.venue, name: venueName, slug }}
        categories={preview.categories}
        dishes={preview.dishes}
        theme={liveTheme}
        options={menuOptions}
      />

      {confirmArchive ? (
        <ConfirmDialog
          title="Архивировать заведение?"
          message="Заведение исчезнет из кабинета, а меню перестанет открываться. Данные останутся в системе."
          confirmLabel="Архивировать"
          pending={pending}
          onConfirm={() => void archiveVenue()}
          onCancel={() => setConfirmArchive(false)}
        />
      ) : null}
    </form>
  );
}

function ColorField({
  name,
  label,
  value,
  locked = false,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  locked?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-fg">
      {label}
      <span
        className={cx(
          "flex h-11 items-center gap-3 rounded-xl border border-line-strong bg-surface-2 px-3 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30",
          locked && "opacity-60",
        )}
      >
        <input
          type="color"
          value={value}
          disabled={locked}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          aria-label={`${label} — выбор цвета`}
          className="size-7 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <input
          name={name}
          value={value}
          readOnly={locked}
          onChange={(event) => onChange(event.target.value)}
          pattern="#[0-9A-Fa-f]{6}"
          required
          className="w-24 bg-transparent font-mono text-sm text-fg outline-none"
        />
        <span className="text-xs font-normal text-faint">HEX</span>
      </span>
    </label>
  );
}

/** Описание заведения для гостей: до 1000 символов, переносы строк сохраняются. */
function AboutField({ defaultValue }: { defaultValue: string }) {
  const [length, setLength] = useState(defaultValue.length);
  return (
    <Field
      label="О заведении"
      className="sm:col-span-2"
      hint="Большой текст для гостей: кухня, атмосфера, режим. Не больше 1 000 символов."
    >
      <Textarea
        name="about"
        rows={6}
        maxLength={1000}
        defaultValue={defaultValue}
        onChange={(event) => setLength(event.target.value.length)}
      />
      <span className="self-end text-xs text-muted">{length} / 1 000</span>
    </Field>
  );
}

function ContactField({
  name,
  label,
  defaultValue,
  type = "text",
  placeholder,
}: {
  name: string;
  label: string;
  defaultValue: string;
  type?: string;
  placeholder?: string;
}) {
  return (
    <Field label={label}>
      <TextInput
        name={name}
        type={type}
        defaultValue={defaultValue}
        maxLength={1000}
        placeholder={placeholder}
      />
    </Field>
  );
}

function ImageUploadCard({
  preset,
  image,
  uploading,
  onChange,
  onRemove,
  dimmed = false,
  checker = false,
  className,
}: {
  preset: ImagePreset;
  image: UploadedImage;
  uploading: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
  dimmed?: boolean;
  /** Шахматный фон показывает прозрачность логотипа. */
  checker?: boolean;
  className?: string;
}) {
  const guide = IMAGE_GUIDES[preset];
  return (
    <div
      className={cx(
        "flex flex-col rounded-xl border border-line bg-surface-2/60 p-4",
        dimmed && "opacity-60",
        className,
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-sm font-semibold text-fg">{guide.title}</p>
        <p className="text-xs font-medium text-warn">Рекомендуем {guide.size}</p>
      </div>
      <div
        className={cx(
          "relative mt-3 flex items-center justify-center overflow-hidden rounded-lg border border-line bg-canvas",
          guide.boxClass,
          preset === "header" && "self-start",
        )}
        style={
          checker
            ? {
                backgroundImage:
                  "conic-gradient(#2a2f3a 25%, #1e222a 0 50%, #2a2f3a 0 75%, #1e222a 0)",
                backgroundSize: "16px 16px",
              }
            : undefined
        }
      >
        {image.url ? (
          <Image
            src={image.url}
            alt={guide.title}
            fill
            unoptimized
            className={preset === "logo" ? "object-contain p-2" : "object-cover"}
          />
        ) : (
          <span className="flex flex-col items-center gap-1 text-xs text-faint">
            <ImageUp aria-hidden="true" className="size-5" />
            Не загружено
          </span>
        )}
      </div>
      {image.meta ? <p className="mt-2 text-xs text-ok">Загружено: {image.meta}</p> : null}
      <ul className="mt-3 flex flex-col gap-1 text-xs leading-5 text-muted">
        {guide.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <label
          className={cx(
            "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface-2 px-3 text-xs font-medium text-fg transition-colors hover:bg-raised",
            uploading && "pointer-events-none opacity-60",
          )}
        >
          <ImageUp aria-hidden="true" className="size-4" />
          {uploading ? "Загрузка…" : image.url ? "Заменить" : "Загрузить"}
          <input
            type="file"
            accept={
              preset === "logo"
                ? "image/png,image/webp,image/jpeg,image/avif"
                : "image/jpeg,image/png,image/webp,image/avif,image/heic"
            }
            onChange={onChange}
            disabled={uploading}
            aria-label={`${guide.title}: выбрать файл`}
            className="sr-only"
          />
        </label>
        {image.url ? (
          <Button size="sm" variant="ghost" onClick={onRemove}>
            Убрать
          </Button>
        ) : null}
      </div>
    </div>
  );
}
