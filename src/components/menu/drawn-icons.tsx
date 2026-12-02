import type { ReactNode, SVGProps } from "react";

/**
 * Значки разделов меню, нарисованные под типовые разделы меню: линейные, 24 × 24, цвет задаёт
 * `currentColor`. В меню и в админке цвет берётся из темы: на светлой теме значки тёмные,
 * на тёмной светлые. Отдельных светлых и тёмных файлов нет.
 */
export type DrawnIconProps = SVGProps<SVGSVGElement>;

function drawn(name: string, shapes: ReactNode) {
  function DrawnIcon(props: DrawnIconProps) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...props}
      >
        {shapes}
      </svg>
    );
  }
  DrawnIcon.displayName = name;
  return DrawnIcon;
}

const BOWL = "M3 12h18c0 4.4-4 8-9 8s-9-3.6-9-8z";

/** Мезе: пиала с хумусом и веточкой зелени. */
export const MezeIcon = drawn(
  "MezeIcon",
  <>
    <path d="M3 13h18c0 3.9-4 7-9 7s-9-3.1-9-7z" />
    <path d="M6.5 13c0-2.3 2.5-4 5.5-4s5.5 1.7 5.5 4" />
    <path d="M12 9V6" />
    <path d="M9.8 7.6 12 6l2.2 1.6" />
  </>,
);

/** Холодные закуски: снежинка. */
export const ColdStartersIcon = drawn(
  "ColdStartersIcon",
  <>
    <g>
      <path d="M12 3v18" />
      <path d="M9.5 5.5 12 7.5l2.5-2" />
      <path d="M9.5 18.5 12 16.5l2.5 2" />
    </g>
    <g transform="rotate(60 12 12)">
      <path d="M12 3v18" />
      <path d="M9.5 5.5 12 7.5l2.5-2" />
      <path d="M9.5 18.5 12 16.5l2.5 2" />
    </g>
    <g transform="rotate(120 12 12)">
      <path d="M12 3v18" />
      <path d="M9.5 5.5 12 7.5l2.5-2" />
      <path d="M9.5 18.5 12 16.5l2.5 2" />
    </g>
  </>,
);

/** Салаты: миска с листьями. */
export const SaladBowlIcon = drawn(
  "SaladBowlIcon",
  <>
    <path d={BOWL} />
    <path d="M7.5 12C7 8.6 8.8 6 12 5.5c.5 3.4-1.3 6-4.5 6.5z" />
    <path d="M12.5 12c0-3.2 2-5.2 5-5.2 0 3.2-2 5.2-5 5.2z" />
  </>,
);

/** Горячие закуски: сковорода с паром. */
export const HotStartersIcon = drawn(
  "HotStartersIcon",
  <>
    <path d="M3 12h13v4a3.5 3.5 0 0 1-3.5 3.5h-6A3.5 3.5 0 0 1 3 16z" />
    <path d="M16 13.5h5" />
    <path d="M6.5 9c-1-1 1-2 0-3.5" />
    <path d="M10 9c-1-1 1-2 0-3.5" />
    <path d="M13.5 9c-1-1 1-2 0-3.5" />
  </>,
);

/** Супы: тарелка супа с паром и ложкой. */
export const SoupBowlIcon = drawn(
  "SoupBowlIcon",
  <>
    <path d={BOWL} />
    <path d="M7.5 9c-1-1 1-2 0-3.5" />
    <path d="M11.5 9c-1-1 1-2 0-3.5" />
    <path d="M18.5 3.5 15 11" />
  </>,
);

/** Горячие блюда: клош над тарелкой. */
export const HotDishesIcon = drawn(
  "HotDishesIcon",
  <>
    <path d="M2.5 19.5h19" />
    <path d="M4.5 17.5a7.5 7.5 0 0 1 15 0z" />
    <path d="M12 10V8" />
    <circle cx="12" cy="7" r="1.1" />
    <path d="M8 14.5a4.2 4.2 0 0 1 2.2-2.4" />
  </>,
);

/** Пасты: гнездо спагетти и вилка. */
export const PastaIcon = drawn(
  "PastaIcon",
  <>
    <path d="M16.5 3v18" />
    <path d="M14 3v4.5a2.5 2.5 0 0 0 5 0V3" />
    <path d="M2.5 14c0-3.2 2.9-5.5 6-5.5s6 2.3 6 5.5-2.9 5.5-6 5.5-6-2.3-6-5.5z" />
    <path d="M5.8 14c0-1.7 1.4-3 3.2-3s3.2 1.3 3.2 3" />
    <path d="M7.6 14c0-.9.7-1.5 1.4-1.5" />
  </>,
);

/** Мангал: шампур с мясом над огнём. */
export const GrillIcon = drawn(
  "GrillIcon",
  <>
    <path d="M2 7h20" />
    <rect x="4" y="3.5" width="4.6" height="7" rx="1.6" />
    <rect x="9.7" y="3.5" width="4.6" height="7" rx="1.6" />
    <rect x="15.4" y="3.5" width="4.6" height="7" rx="1.6" />
    <path d="M12 21c-3 0-4.5-1.8-4.5-3.8 0-1.8 1.4-2.8 1.9-4.2.5 1 1.9 1.5 1.9 2.9 1-.9 1.4-2.2 1.4-3.4 1.9 1.3 3.8 3.1 3.8 4.9 0 2-1.5 3.6-4.5 3.6z" />
  </>,
);

/** Мучные изделия: пирог. */
export const PiesIcon = drawn(
  "PiesIcon",
  <>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
    <circle cx="12" cy="12" r=".7" />
  </>,
);

/** Гарниры: картошка фри в коробке. */
export const SidesIcon = drawn(
  "SidesIcon",
  <>
    <path d="M5.5 11 7 21h10l1.5-10z" />
    <path d="M6.2 15h11.6" />
    <path d="M8.5 11V4" />
    <path d="M11.5 11V2.8" />
    <path d="M14.5 11V4.3" />
    <path d="M17 11V6" />
  </>,
);

/** Десерты: капкейк с вишенкой. */
export const DessertIcon = drawn(
  "DessertIcon",
  <>
    <path d="M6 13l1.4 7.5h9.2L18 13z" />
    <path d="M5 13c0-3.6 3-6 7-6s7 2.4 7 6z" />
    <path d="M12 7V5.2" />
    <circle cx="12" cy="4" r="1.3" />
    <path d="M10 13.5l.7 6.5M14 13.5l-.7 6.5" />
  </>,
);

/** Домашнее варенье: банка. */
export const JamIcon = drawn(
  "JamIcon",
  <>
    <path d="M7 3h10v3H7z" />
    <path d="M6 6h12v13a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" />
    <rect x="8.5" y="11" width="7" height="6.5" rx="1.2" />
    <circle cx="12" cy="14.3" r="1.5" />
  </>,
);

/** Соусы: бутылка. */
export const SauceIcon = drawn(
  "SauceIcon",
  <>
    <path d="M10 2.5h4v2.5h-4z" />
    <path d="M10.6 5v2.4" />
    <path d="M13.4 5v2.4" />
    <path d="M8 10a2.6 2.6 0 0 1 2.6-2.6h2.8A2.6 2.6 0 0 1 16 10v10a1.6 1.6 0 0 1-1.6 1.6H9.6A1.6 1.6 0 0 1 8 20z" />
    <path d="M8 12.5h8" />
    <path d="M8 17.5h8" />
  </>,
);
