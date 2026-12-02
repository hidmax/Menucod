import type { BillingPlan } from "@prisma/client";

export const STANDARD_TARIFFS = [
  { code: "MONTH", plan: "MONTH", amountKopecks: 800_000, label: "Месяц · 8 000 ₽" },
  { code: "QUARTER", plan: "QUARTER", amountKopecks: 2_400_000, label: "Квартал · 24 000 ₽" },
  { code: "YEAR", plan: "YEAR", amountKopecks: 9_000_000, label: "Год · 90 000 ₽" },
] as const satisfies ReadonlyArray<{
  code: string;
  plan: BillingPlan;
  amountKopecks: number;
  label: string;
}>;

export const BILLING_PERIOD_MONTHS: Record<BillingPlan, number> = {
  MONTH: 1,
  QUARTER: 3,
  YEAR: 12,
};

const PLAN_CODE_LABELS: Record<string, string> = {
  MONTH: "Месяц",
  QUARTER: "Квартал",
  YEAR: "Год",
  CUSTOM: "Индивидуальный тариф",
  MONTH_3000: "Месяц · 3 000 ₽",
  MONTH_5000: "Месяц · 5 000 ₽",
  VIP: "VIP",
};

export function getPlanCodeLabel(code: string): string {
  return PLAN_CODE_LABELS[code] ?? code;
}

export function getTariffAmount(code: string): number | null {
  return STANDARD_TARIFFS.find((tariff) => tariff.code === code)?.amountKopecks ?? null;
}

export function getTariffPlan(code: string): BillingPlan | null {
  return STANDARD_TARIFFS.find((tariff) => tariff.code === code)?.plan ?? null;
}
