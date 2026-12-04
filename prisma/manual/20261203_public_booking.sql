-- Etapa F: Auto-Agendamiento Público (/agendar) + Mercado Pago Checkout Pro.
-- Migración aditiva e idempotente (segura para producción).

-- 1. Enum de modo de agenda pública por salón
DO $$ BEGIN
  CREATE TYPE "PublicBookingMode" AS ENUM (
    'DISABLED',
    'REQUEST_ONLY',
    'DEPOSIT_REQUIRED',
    'FLEXIBLE'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Configuración de agenda pública y anticipo en línea en Business
ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "publicBookingMode" "PublicBookingMode" NOT NULL DEFAULT 'REQUEST_ONLY',
  ADD COLUMN IF NOT EXISTS "publicBookingDepositType" TEXT NOT NULL DEFAULT 'FIXED',
  ADD COLUMN IF NOT EXISTS "publicBookingDepositValue" DOUBLE PRECISION NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "publicBookingNote" TEXT;

-- 3. Metadatos de origen y apartado temporal (hold 15 min) en Appointment
ALTER TABLE "Appointment"
  ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'ADMIN',
  ADD COLUMN IF NOT EXISTS "holdExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "mpPreferenceId" TEXT,
  ADD COLUMN IF NOT EXISTS "depositAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "Appointment_businessId_holdExpiresAt_idx"
  ON "Appointment" ("businessId", "holdExpiresAt")
  WHERE "holdExpiresAt" IS NOT NULL;
