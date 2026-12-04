-- Etapa I: Panel SuperAdmin (pruebas de 30 días, suscripciones y pagos de salones).
-- Migración aditiva e idempotente (segura para producción).

-- 1. Flag de SuperAdmin en User
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false;

-- Marcar al dueño de la plataforma como SuperAdmin
UPDATE "User"
SET "isSuperAdmin" = true
WHERE lower("email") = 'laorozcoe@gmail.com';

-- 2. Enum de estatus de suscripción por salón
DO $$ BEGIN
  CREATE TYPE "SubscriptionStatus" AS ENUM (
    'TRIAL',
    'ACTIVE',
    'PAST_DUE',
    'SUSPENDED',
    'LIFETIME'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 3. Campos de suscripción y facturación en Business
ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "subscriptionStatus" "SubscriptionStatus" NOT NULL DEFAULT 'TRIAL',
  ADD COLUMN IF NOT EXISTS "trialEndsAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "paidUntil" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "monthlyPrice" DOUBLE PRECISION NOT NULL DEFAULT 499,
  ADD COLUMN IF NOT EXISTS "billingNotes" TEXT;

-- Dejar el salón demo sin vencimiento y salones existentes activos al corriente
UPDATE "Business"
SET "subscriptionStatus" = 'LIFETIME'
WHERE "slug" = 'demo-glamos';

UPDATE "Business"
SET "subscriptionStatus" = 'ACTIVE'
WHERE "slug" <> 'demo-glamos'
  AND "trialEndsAt" IS NULL
  AND "paidUntil" IS NULL
  AND "subscriptionStatus" = 'TRIAL';

-- 4. Historial de pagos mensuales de cada salón
CREATE TABLE IF NOT EXISTS "SubscriptionPayment" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "method" TEXT NOT NULL DEFAULT 'TRANSFER',
  "periodStart" TIMESTAMP(3) NOT NULL,
  "periodEnd" TIMESTAMP(3) NOT NULL,
  "notes" TEXT,
  "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SubscriptionPayment_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "SubscriptionPayment"
    ADD CONSTRAINT "SubscriptionPayment_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "SubscriptionPayment_businessId_paidAt_idx"
  ON "SubscriptionPayment" ("businessId", "paidAt" DESC);
