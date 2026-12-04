-- Etapa H (Fase 4): WhatsApp Automático vía Meta Cloud API en coexistencia con wa.me.
-- Migración aditiva e idempotente (segura para producción).

-- 1. Enum de modo de WhatsApp por salón
DO $$ BEGIN
  CREATE TYPE "WhatsAppMode" AS ENUM (
    'ASSISTED',
    'GLAMOS_MANAGED',
    'OWN_WABA'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Configuración WhatsApp Cloud API en Business
ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "whatsappMode" "WhatsAppMode" NOT NULL DEFAULT 'ASSISTED',
  ADD COLUMN IF NOT EXISTS "waPhoneNumberId" TEXT,
  ADD COLUMN IF NOT EXISTS "waBusinessAccountId" TEXT,
  ADD COLUMN IF NOT EXISTS "waAccessToken" TEXT,
  ADD COLUMN IF NOT EXISTS "waWebhookVerifyToken" TEXT,
  ADD COLUMN IF NOT EXISTS "waAutoRemind24h" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "waAutoRetouch" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "waTemplateReminderName" TEXT NOT NULL DEFAULT 'glamos_recordatorio_cita',
  ADD COLUMN IF NOT EXISTS "waTemplateRetouchName" TEXT NOT NULL DEFAULT 'glamos_recordatorio_retoque',
  ADD COLUMN IF NOT EXISTS "waTemplateLang" TEXT NOT NULL DEFAULT 'es_MX';

-- 3. Opt-in de WhatsApp automático en Client (opt-out al responder BAJA/STOP)
ALTER TABLE "Client"
  ADD COLUMN IF NOT EXISTS "whatsappOptIn" BOOLEAN NOT NULL DEFAULT true;

-- 4. Marca de envío de recordatorio 24h en Appointment (idempotencia del cron)
ALTER TABLE "Appointment"
  ADD COLUMN IF NOT EXISTS "waReminderSentAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Appointment_businessId_start_waReminder_idx"
  ON "Appointment" ("businessId", "start")
  WHERE "active" = true AND "waReminderSentAt" IS NULL;

-- 5. Bitácora de envíos y respuestas de WhatsApp Cloud API
CREATE TABLE IF NOT EXISTS "WhatsAppLog" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "clientId" TEXT,
  "appointmentId" TEXT,
  "phone" TEXT NOT NULL,
  "direction" TEXT NOT NULL DEFAULT 'OUTBOUND',
  "kind" TEXT NOT NULL,
  "mode" "WhatsAppMode" NOT NULL DEFAULT 'GLAMOS_MANAGED',
  "status" TEXT NOT NULL DEFAULT 'SENT',
  "providerMessageId" TEXT,
  "bodyPreview" TEXT,
  "errorMessage" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "WhatsAppLog_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "WhatsAppLog"
    ADD CONSTRAINT "WhatsAppLog_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "WhatsAppLog"
    ADD CONSTRAINT "WhatsAppLog_clientId_fkey"
    FOREIGN KEY ("clientId") REFERENCES "Client"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "WhatsAppLog"
    ADD CONSTRAINT "WhatsAppLog_appointmentId_fkey"
    FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "WhatsAppLog_businessId_createdAt_idx"
  ON "WhatsAppLog" ("businessId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "WhatsAppLog_businessId_appointmentId_kind_idx"
  ON "WhatsAppLog" ("businessId", "appointmentId", "kind");
