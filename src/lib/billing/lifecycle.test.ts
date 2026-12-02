import assert from "node:assert/strict";
import { test } from "node:test";

import {
  addCalendarMonths,
  calculateCurrentPeriodEnd,
  getAutomaticSubscriptionTransition,
  getDueSubscriptionTransitions,
} from "./lifecycle";

const now = new Date("2026-01-31T12:30:00.000Z");

test("renewal extends from a future paid period and clamps month-end dates", () => {
  assert.equal(
    calculateCurrentPeriodEnd({
      now,
      status: "ACTIVE",
      currentPeriodEnd: now,
      plan: "MONTH",
    }).toISOString(),
    "2026-02-28T12:30:00.000Z",
  );
});

test("renewal after an expired period starts from now", () => {
  const result = calculateCurrentPeriodEnd({
    now,
    status: "SUSPENDED",
    currentPeriodEnd: new Date("2025-10-01T00:00:00.000Z"),
    plan: "QUARTER",
  });
  assert.equal(result.toISOString(), "2026-04-30T12:30:00.000Z");
});

test("payment during trial preserves the remaining trial before adding the paid term", () => {
  const result = calculateCurrentPeriodEnd({
    now,
    status: "TRIAL",
    currentPeriodEnd: null,
    trialEndsAt: new Date("2026-02-10T12:30:00.000Z"),
    plan: "MONTH",
  });
  assert.equal(result.toISOString(), "2026-03-10T12:30:00.000Z");
});

test("expired trial and active periods move to a five-day grace period", () => {
  const trialEnd = new Date("2026-01-31T12:30:00.000Z");
  assert.deepEqual(
    getAutomaticSubscriptionTransition(
      {
        status: "TRIAL",
        trialEndsAt: trialEnd,
        currentPeriodEnd: null,
        graceEndsAt: null,
      },
      trialEnd,
    ),
    {
      from: "TRIAL",
      to: "GRACE",
      graceEndsAt: new Date("2026-02-05T12:30:00.000Z"),
    },
  );
});

test("grace ends exactly at graceEndsAt and then suspends", () => {
  const graceEndsAt = new Date("2026-02-05T12:30:00.000Z");
  assert.equal(
    getAutomaticSubscriptionTransition(
      { status: "GRACE", trialEndsAt: null, currentPeriodEnd: null, graceEndsAt },
      new Date(graceEndsAt.getTime() - 1),
    ),
    null,
  );
  assert.deepEqual(
    getAutomaticSubscriptionTransition(
      { status: "GRACE", trialEndsAt: null, currentPeriodEnd: null, graceEndsAt },
      graceEndsAt,
    ),
    { from: "GRACE", to: "SUSPENDED", graceEndsAt: null },
  );
});

test("Grace override is honored and calendar-month addition is deterministic", () => {
  assert.equal(
    getAutomaticSubscriptionTransition(
      {
        status: "ACTIVE",
        currentPeriodEnd: now,
        trialEndsAt: null,
        graceEndsAt: null,
        graceDaysOverride: 3,
      },
      now,
    )?.graceEndsAt?.toISOString(),
    "2026-02-03T12:30:00.000Z",
  );
  assert.throws(() => addCalendarMonths(now, 0), /от 1 до 120/);
});

test("a delayed run records both transitions, including zero-day grace", () => {
  const now = new Date("2026-11-25T12:00:00Z");
  const graceEndsAt = new Date("2026-11-24T12:00:00Z");
  const transitions = getDueSubscriptionTransitions(
    {
      status: "ACTIVE",
      currentPeriodEnd: new Date("2026-11-19T12:00:00Z"),
      trialEndsAt: null,
      graceEndsAt: null,
    },
    now,
  );
  assert.deepEqual(transitions, [
    { from: "ACTIVE", to: "GRACE", graceEndsAt },
    { from: "GRACE", to: "SUSPENDED", graceEndsAt: null },
  ]);
  assert.deepEqual(
    getDueSubscriptionTransitions(
      {
        status: "TRIAL",
        currentPeriodEnd: null,
        trialEndsAt: now,
        graceEndsAt: null,
        graceDaysOverride: 0,
      },
      now,
    ).map(({ to }) => to),
    ["GRACE", "SUSPENDED"],
  );
});
