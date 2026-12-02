-- Subscription lifecycle and release-2-ready tariff codes.
ALTER TABLE "subscriptions"
    ADD COLUMN "graceEndsAt" TIMESTAMP(3),
    ADD COLUMN "planCode" VARCHAR(32) NOT NULL DEFAULT 'MONTH';

ALTER TABLE "invoices"
    ADD COLUMN "planCode" VARCHAR(32) NOT NULL DEFAULT 'MONTH';

-- Preserve existing period choices when introducing a separate product/tariff code.
UPDATE "subscriptions" SET "planCode" = "plan"::text;
UPDATE "invoices" SET "planCode" = "plan"::text;

CREATE INDEX "subscriptions_status_trialEndsAt_idx"
    ON "subscriptions"("status", "trialEndsAt");
CREATE INDEX "subscriptions_status_graceEndsAt_idx"
    ON "subscriptions"("status", "graceEndsAt");
