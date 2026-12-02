"use client";

import { useEffect, useRef } from "react";

/**
 * Кнопки «назад» и «вперёд» телефона и браузера работают внутри меню: каждое открытое окно
 * (просмотр блюда, поиск, «Мой выбор», «О заведении») занимает одну запись истории,
 * «назад» закрывает верхнее окно, а страница меню остаётся на месте.
 *
 * `depth` — сколько окон открыто сейчас. Когда пользователь возвращается назад сам,
 * вызывается `onBack(remaining)`: надо закрыть окна, пока не останется `remaining`.
 * Закрытие окон из интерфейса (крестик, выбор блюда в поиске) убирает записи истории тихо.
 */
export function useHistoryLayers(
  depth: number,
  onBack: (remaining: number) => void,
  enabled: boolean,
) {
  const pushedRef = useRef(0);
  const silentPopsRef = useRef(0);
  const depthRef = useRef(depth);
  const onBackRef = useRef(onBack);

  useEffect(() => {
    depthRef.current = depth;
    onBackRef.current = onBack;
  });

  useEffect(() => {
    if (!enabled) return;
    // После перезагрузки браузер помнит состояние записи: сбрасываем, чтобы счёт окон начался с нуля.
    if (window.history.state?.pmLayers) window.history.replaceState({ pmLayers: 0 }, "");
    // Иначе браузер после перехода по истории возвращает старую прокрутку и сбивает возврат к блюду.
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";

    function onPopState(event: PopStateEvent) {
      if (silentPopsRef.current > 0) {
        silentPopsRef.current -= 1;
        return;
      }
      const remaining = Number(event.state?.pmLayers ?? 0) || 0;
      pushedRef.current = remaining;
      if (remaining < depthRef.current) onBackRef.current(remaining);
    }
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.history.scrollRestoration = previousRestoration;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const pushed = pushedRef.current;
    if (depth > pushed) {
      for (let level = pushed + 1; level <= depth; level += 1) {
        window.history.pushState({ pmLayers: level }, "");
      }
      pushedRef.current = depth;
    } else if (depth < pushed) {
      silentPopsRef.current += 1;
      pushedRef.current = depth;
      window.history.go(depth - pushed);
    }
  }, [depth, enabled]);
}
