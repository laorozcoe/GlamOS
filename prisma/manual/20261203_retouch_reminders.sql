-- Etapa E (Fase 3): Recordatorios de retoque en catálogo de servicios y seguimiento WhatsApp.
-- Migración aditiva e idempotente (segura para producción).

-- 1. Días recomendados de retoque por servicio (null = no requiere retoque)
ALTER TABLE "Service"
  ADD COLUMN IF NOT EXISTS "retouchDays" INTEGER;

CREATE INDEX IF NOT EXISTS "Service_businessId_retouchDays_idx"
  ON "Service" ("businessId", "retouchDays")
  WHERE "active" = true AND "retouchDays" IS NOT NULL;

-- 2. Enum de estatus de seguimiento de retoque
DO $$ BEGIN
  CREATE TYPE "RetouchContactStatus" AS ENUM ('SENT', 'DISMISSED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 3. Registro de seguimiento de retoques enviados o descartados (evita duplicar avisos)
CREATE TABLE IF NOT EXISTS "RetouchContact" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "clientId" TEXT,
  "phone" TEXT,
  "saleId" TEXT,
  "serviceId" TEXT,
  "serviceName" TEXT NOT NULL,
  "status" "RetouchContactStatus" NOT NULL DEFAULT 'SENT',
  "contactedByEmployeeId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RetouchContact_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
  ALTER TABLE "RetouchContact"
    ADD CONSTRAINT "RetouchContact_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RetouchContact"
    ADD CONSTRAINT "RetouchContact_clientId_fkey"
    FOREIGN KEY ("clientId") REFERENCES "Client"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RetouchContact"
    ADD CONSTRAINT "RetouchContact_saleId_fkey"
    FOREIGN KEY ("saleId") REFERENCES "Sale"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RetouchContact"
    ADD CONSTRAINT "RetouchContact_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "RetouchContact"
    ADD CONSTRAINT "RetouchContact_contactedByEmployeeId_fkey"
    FOREIGN KEY ("contactedByEmployeeId") REFERENCES "Employee"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "RetouchContact_businessId_createdAt_idx"
  ON "RetouchContact" ("businessId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "RetouchContact_businessId_saleId_serviceId_idx"
  ON "RetouchContact" ("businessId", "saleId", "serviceId");
