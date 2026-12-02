import { Handshake, ListChecks, Palette, QrCode, Store, UsersRound } from "lucide-react";
import Link from "next/link";
import type { ComponentType } from "react";

import { LinkButton } from "@/components/ui/button";
import { GLOBAL_ROLE_LABELS } from "@/lib/labels";
import { PRIVACY_POLICY_PATH } from "@/lib/privacy";

type Icon = ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: "true" }>;

const features: { icon: Icon; title: string; text: string }[] = [
  {
    icon: ListChecks,
    title: "Конструктор меню",
    text: "Категории, блюда, варианты цен и фото. Закончилось блюдо — один клик в стоп-листе, и гости его больше не заказывают.",
  },
  {
    icon: Palette,
    title: "Оформление под бренд",
    text: "Цвета, шрифты и логотип вашего заведения. Всё, что вы меняете, сразу видно в живом превью.",
  },
  {
    icon: QrCode,
    title: "QR-код для печати",
    text: "Скачайте код в PNG или SVG и разместите на столах. Адрес меню не меняется, даже если вы переименуете заведение.",
  },
];

const audiences: { icon: Icon; role: string; text: string }[] = [
  {
    icon: Store,
    role: GLOBAL_ROLE_LABELS.CLIENT,
    text: "Ведёт своё меню: наполняет, оформляет и печатает QR-код.",
  },
  {
    icon: UsersRound,
    role: GLOBAL_ROLE_LABELS.AGENT,
    text: "Приводит новых клиентов и получает вознаграждение.",
  },
  {
    icon: Handshake,
    role: GLOBAL_ROLE_LABELS.PARTNER,
    text: "Помогает заведениям с меню и сопровождает их.",
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-1 flex-col gap-14 px-4 py-10 sm:px-6 sm:py-16">
      <header className="flex flex-col gap-5">
        <p className="text-xs font-medium tracking-[0.2em] text-primary uppercase">DigitalMenu</p>
        <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-fg sm:text-5xl sm:leading-[1.1]">
          Платформа QR-меню для ресторанов
        </h1>
        <p className="max-w-2xl text-base leading-7 text-muted">
          Соберите электронное меню, оформите его в стиле вашего заведения и разместите QR-код на
          столах. Гости открывают меню по камере телефона, без установки приложений.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <LinkButton href="/register" variant="primary" size="lg">
            Создать аккаунт
          </LinkButton>
          <LinkButton href="/login" variant="secondary" size="lg">
            Войти
          </LinkButton>
        </div>
      </header>

      <section aria-label="Возможности" className="grid gap-4 md:grid-cols-3">
        {features.map(({ icon: Icon, title, text }) => (
          <article key={title} className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
            <span className="mb-4 inline-flex size-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
            </span>
            <h2 className="text-lg font-semibold tracking-tight text-fg">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted">{text}</p>
          </article>
        ))}
      </section>

      <section className="flex flex-col gap-5">
        <h2 className="text-2xl font-semibold tracking-tight text-fg">Для кого</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {audiences.map(({ icon: Icon, role, text }) => (
            <div
              key={role}
              className="flex items-start gap-4 rounded-2xl border border-line bg-surface p-5"
            >
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted">
                <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-fg">{role}</h3>
                <p className="mt-1 text-sm leading-6 text-muted">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-6 text-sm text-muted">
        <span>© DigitalMenu</span>
        <Link
          href={PRIVACY_POLICY_PATH}
          className="inline-flex min-h-10 items-center text-primary hover:text-primary-hover hover:underline"
        >
          Политика конфиденциальности
        </Link>
      </footer>
    </main>
  );
}
