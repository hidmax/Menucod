import type { BillingPlan, SubscriptionStatus } from "@prisma/client";

export const DEFAULT_GRACE_DAYS = 5;

const BILLING_PLAN_MONTHS: Record<BillingPlan, number> = {
  MONTH: 1,
  QUARTER: 3,
  YEAR: 12,
};

export type SubscriptionLifecycleInput = {
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
  trialEndsAt: Date | null;
  graceEndsAt: Date | null;
  graceDaysOverride?: number | null;
};

export type AutomaticSubscriptionTransition =
  | { from: "TRIAL" | "ACTIVE"; to: "GRACE"; graceEndsAt: Date }
  | { from: "GRACE"; to: "SUSPENDED"; graceEndsAt: null };

export function addCalendarMonths(start: Date, months: number): Date {
  if (!Number.isInteger(months) || months < 1 || months > 120) {
    throw new Error("Период подписки должен составлять от 1 до 120 месяцев.");
  }

  const result = new Date(start);
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result;
}

export function calculateCurrentPeriodEnd(input: {
  now: Date;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
  trialEndsAt?: Date | null;
  plan: BillingPlan;
}): Date {
  const candidates: Array<Date | null> =
    input.status === "TRIAL"
      ? [input.currentPeriodEnd, input.trialEndsAt ?? null]
      : [input.currentPeriodEnd];
  const anchor = candidates.reduce<Date>(
    (latest, candidate) =>
      candidate && candidate.getTime() > latest.getTime() ? candidate : latest,
    input.now,
  );
  return addCalendarMonths(anchor, BILLING_PLAN_MONTHS[input.plan]);
}

export function getAutomaticSubscriptionTransition(
  subscription: SubscriptionLifecycleInput,
  now: Date,
): AutomaticSubscriptionTransition | null {
  const graceDays = subscription.graceDaysOverride ?? DEFAULT_GRACE_DAYS;
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 90) {
    throw new Error("Переопределение Grace должно быть от 0 до 90 дней.");
  }

  if (
    subscription.status === "TRIAL" &&
    subscription.trialEndsAt &&
    subscription.trialEndsAt.getTime() <= now.getTime()
  ) {
    return {
      from: "TRIAL",
      to: "GRACE",
      graceEndsAt: new Date(subscription.trialEndsAt.getTime() + graceDays * 86_400_000),
    };
  }

  if (
    subscription.status === "ACTIVE" &&
    subscription.currentPeriodEnd &&
    subscription.currentPeriodEnd.getTime() <= now.getTime()
  ) {
    return {
      from: "ACTIVE",
      to: "GRACE",
      graceEndsAt: new Date(subscription.currentPeriodEnd.getTime() + graceDays * 86_400_000),
    };
  }

  if (
    subscription.status === "GRACE" &&
    subscription.graceEndsAt &&
    subscription.graceEndsAt.getTime() <= now.getTime()
  ) {
    return { from: "GRACE", to: "SUSPENDED", graceEndsAt: null };
  }

  return null;
}

/** Preserve both audited transitions when a delayed run crosses the grace deadline. */
export function getDueSubscriptionTransitions(
  subscription: SubscriptionLifecycleInput,
  now: Date,
): AutomaticSubscriptionTransition[] {
  const first = getAutomaticSubscriptionTransition(subscription, now);
  if (!first) return [];
  if (first.to === "GRACE" && first.graceEndsAt.getTime() <= now.getTime()) {
    return [first, { from: "GRACE", to: "SUSPENDED", graceEndsAt: null }];
  }
  return [first];
}
