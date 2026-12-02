"use client";

import { Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { PublicMenuViewProps } from "@/lib/menu/public-types";

import { PublicMenuView } from "./public-menu-view";

type LiveMenuPreviewProps = Omit<PublicMenuViewProps, "preview">;
type LiveMenuPreviewOwnProps = LiveMenuPreviewProps & {
  /** Кнопка открытия на телефоне: круглая и закреплена внизу экрана, а не строкой в потоке. */
  floatingTrigger?: boolean;
};

/** Живое превью: на ПК — рамка справа, на телефоне — полноэкранный просмотр. Тема берётся из настроек. */
export function LiveMenuPreview({ floatingTrigger = false, ...props }: LiveMenuPreviewOwnProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <aside className="sticky top-24 hidden self-start xl:block">
        <h2 className="mb-3 font-semibold text-fg">Живое превью</h2>
        <PhoneFrame {...props} />
      </aside>

      {floatingTrigger ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Предпросмотр в смартфоне"
          className="fixed right-4 bottom-4 z-20 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-white shadow-2xl shadow-black/50 transition-colors hover:bg-primary-hover xl:hidden"
        >
          <Smartphone aria-hidden="true" className="size-5" />
          Как видит гость
        </button>
      ) : (
        <div className="xl:hidden">
          <Button variant="secondary" block size="lg" onClick={() => setOpen(true)}>
            <Smartphone aria-hidden="true" className="size-5" />
            Предпросмотр в смартфоне
          </Button>
        </div>
      )}

      {open ? (
        <div className="fixed inset-0 z-[80] flex flex-col bg-canvas xl:hidden">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
            <h2 className="font-semibold text-fg">Живое превью</h2>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              <X aria-hidden="true" className="size-4" />
              Закрыть
            </Button>
          </header>
          <div className="flex-1 overflow-y-auto p-3">
            <PhoneFrame {...props} />
          </div>
        </div>
      ) : null}
    </>
  );
}

const SCREEN_WIDTH = 440;
const SCREEN_HEIGHT = 956;

/**
 * Экран iPhone 16 Pro Max: 440 × 956 pt (1320 × 2868 px). Меню рисуется в настоящих 440 px и
 * уменьшается под рамку, поэтому вёрстка совпадает с телефоном гостя.
 * Масштабируемый слой создаёт контейнер (layout containment): шапка, окна и экран блюда
 * с position:fixed остаются внутри телефона, а единицы cqh считаются от его высоты.
 */
function PhoneFrame(props: LiveMenuPreviewProps) {
  const screenRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.75);

  useEffect(() => {
    const screen = screenRef.current;
    if (!screen) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setScale(entry.contentRect.width / SCREEN_WIDTH);
    });
    observer.observe(screen);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      className="relative mx-auto rounded-[3rem] border-[7px] border-[#0a0b0e] bg-[#0a0b0e] p-2 shadow-2xl ring-1 ring-line-strong"
      style={{ width: "min(100%, 420px, calc((100dvh - 8rem) * 0.4603))" }}
    >
      <div
        ref={screenRef}
        className="relative w-full overflow-hidden rounded-[2.3rem] bg-white"
        style={{ aspectRatio: `${SCREEN_WIDTH} / ${SCREEN_HEIGHT}` }}
      >
        <div
          className="[container-type:size] absolute top-0 left-0 [contain:layout]"
          style={{
            width: SCREEN_WIDTH,
            height: SCREEN_HEIGHT,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        >
          <div data-preview-scroll className="h-full [scrollbar-width:none] overflow-y-auto">
            <PublicMenuView {...props} preview />
          </div>
        </div>
      </div>
    </div>
  );
}
