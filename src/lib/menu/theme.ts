export const MENU_FONT_OPTIONS = [
  {
    key: "cormorant-onest",
    label: "Cormorant + Onest",
    family: "Onest, system-ui, sans-serif",
    displayFamily: "Cormorant, 'Times New Roman', serif",
  },
  {
    key: "pt-sans",
    label: "PT Sans",
    family: "'PT Sans', sans-serif",
    displayFamily: "'PT Sans', sans-serif",
  },
  {
    key: "roboto",
    label: "Roboto",
    family: "Roboto, sans-serif",
    displayFamily: "Roboto, sans-serif",
  },
  {
    key: "noto-sans",
    label: "Noto Sans",
    family: "'Noto Sans', sans-serif",
    displayFamily: "'Noto Sans', sans-serif",
  },
  { key: "lora", label: "Lora", family: "Lora, serif", displayFamily: "Lora, serif" },
  {
    key: "merriweather",
    label: "Merriweather",
    family: "Merriweather, serif",
    displayFamily: "Merriweather, serif",
  },
] as const;

export const MENU_FONT_KEYS = MENU_FONT_OPTIONS.map(({ key }) => key) as [
  (typeof MENU_FONT_OPTIONS)[number]["key"],
  ...(typeof MENU_FONT_OPTIONS)[number]["key"][],
];

export const MENU_CARD_DISPLAY_OPTIONS = [
  { key: "photo", label: "Крупные фото" },
  { key: "compact", label: "Компактный список" },
] as const;

export const MENU_CARD_DISPLAY_KEYS = MENU_CARD_DISPLAY_OPTIONS.map(({ key }) => key) as [
  (typeof MENU_CARD_DISPLAY_OPTIONS)[number]["key"],
  ...(typeof MENU_CARD_DISPLAY_OPTIONS)[number]["key"][],
];

/** Готовые темы меню с жёстко заданными цветами; свои цвета хранятся отдельно (режим «custom»). */
export const MENU_THEME_PRESETS = {
  light: {
    label: "Светлая",
    backgroundColor: "#F6F0E6",
    textColor: "#2A211A",
    accentColor: "#9A5428",
  },
  dark: {
    label: "Тёмная",
    backgroundColor: "#14110F",
    textColor: "#F2EBE2",
    accentColor: "#D08A5C",
  },
} as const;

export const MENU_COLOR_MODES = ["light", "dark", "custom"] as const;
export type MenuColorMode = (typeof MENU_COLOR_MODES)[number];
export type MenuThemePresetKey = keyof typeof MENU_THEME_PRESETS;

function parseHexColor(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  return [
    Number.parseInt(match[1].slice(0, 2), 16),
    Number.parseInt(match[1].slice(2, 4), 16),
    Number.parseInt(match[1].slice(4, 6), 16),
  ];
}

function linearize(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number | null {
  const rgb = parseHexColor(hex);
  if (!rgb) return null;
  const [red, green, blue] = rgb.map(linearize);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function wcagContrastRatio(first: string, second: string): number | null {
  const firstLuminance = relativeLuminance(first);
  const secondLuminance = relativeLuminance(second);
  if (firstLuminance === null || secondLuminance === null) return null;
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

export function formatContrastRatio(value: number | null): string {
  return value === null ? "—" : `${value.toFixed(2)}:1`;
}

type Rgb = [number, number, number];

function toHex([red, green, blue]: Rgb): string {
  return `#${[red, green, blue]
    .map((channel) =>
      Math.max(0, Math.min(255, Math.round(channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Linear sRGB-space mix: `weight` is the share of `second`, from 0 to 1. */
function mixHex(first: string, second: string, weight: number): string {
  const a = parseHexColor(first) ?? [0, 0, 0];
  const b = parseHexColor(second) ?? [0, 0, 0];
  return toHex([
    a[0] + (b[0] - a[0]) * weight,
    a[1] + (b[1] - a[1]) * weight,
    a[2] + (b[2] - a[2]) * weight,
  ]);
}

function withAlpha(hex: string, alpha: number): string {
  const [red, green, blue] = parseHexColor(hex) ?? [0, 0, 0];
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export type MenuThemeColors = {
  backgroundColor: string;
  textColor: string;
  accentColor: string;
};

export function isDarkMenuTheme(backgroundColor: string): boolean {
  return (relativeLuminance(backgroundColor) ?? 1) < 0.18;
}

/** Text colour for controls filled with the accent colour. */
export function onAccentColor(accentColor: string): string {
  const dark = "#1A120C";
  const light = "#FFFFFF";
  return (wcagContrastRatio(light, accentColor) ?? 0) >= (wcagContrastRatio(dark, accentColor) ?? 0)
    ? light
    : dark;
}

/**
 * Derives the full public-menu palette from the three configurable colours.
 * Light and dark themes share one layout; only these CSS variables differ.
 */
export function menuPaletteVars(theme: MenuThemeColors): Record<`--m-${string}`, string> {
  const { backgroundColor: bg, textColor: text, accentColor: accent } = theme;
  const dark = isDarkMenuTheme(bg);
  return {
    "--m-bg": bg,
    "--m-bg2": dark ? mixHex(bg, text, 0.03) : mixHex(bg, "#FFFFFF", 0.7),
    "--m-surface": dark ? mixHex(bg, text, 0.055) : mixHex(bg, "#FFFFFF", 0.45),
    "--m-surface2": dark ? mixHex(bg, text, 0.095) : mixHex(bg, text, 0.07),
    "--m-outer": dark ? mixHex(bg, "#000000", 0.45) : mixHex(bg, "#000000", 0.06),
    "--m-sticky": withAlpha(bg, 0.94),
    "--m-glass": withAlpha(dark ? mixHex(bg, text, 0.03) : mixHex(bg, "#FFFFFF", 0.7), 0.9),
    "--m-line": withAlpha(text, dark ? 0.09 : 0.11),
    "--m-line2": withAlpha(text, dark ? 0.16 : 0.2),
    "--m-text": text,
    "--m-muted": mixHex(text, bg, 0.34),
    "--m-faint": mixHex(text, bg, dark ? 0.55 : 0.5),
    "--m-accent": accent,
    "--m-accent-hi": dark ? mixHex(accent, "#FFFFFF", 0.22) : mixHex(accent, "#000000", 0.08),
    "--m-accent-lo": dark ? mixHex(accent, bg, 0.35) : mixHex(accent, bg, 0.6),
    "--m-accent-soft": withAlpha(accent, dark ? 0.16 : 0.12),
    "--m-accent-shadow": withAlpha(accent, 0.4),
    "--m-on-accent": onAccentColor(accent),
    "--m-patina": dark ? "#6FB39D" : "#2F7D65",
    "--m-chili": dark ? "#E0745A" : "#C4492F",
  };
}
