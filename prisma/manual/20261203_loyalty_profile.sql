-- Etapa G: Perfil de Lealtad sin contraseña (/c/<token>) + Tarjeta de sellos automática.
-- Migración aditiva e idempotente (segura para producción).

-- 1. Configuración del programa de tarjeta de sellos en Business
ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "loyaltyEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "loyaltyStampsGoal" INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "loyaltyRewardTitle" TEXT NOT NULL DEFAULT '15% de descuento en tu siguiente visita',
  ADD COLUMN IF NOT EXISTS "loyaltyRewardType" TEXT NOT NULL DEFAULT 'PERCENTAGE',
  ADD COLUMN IF NOT EXISTS "loyaltyRewardValue" DOUBLE PRECISION NOT NULL DEFAULT 15;

-- 2. Token público único por clienta para acceso sin contraseña (/c/<token>)
ALTER TABLE "Client"
  ADD COLUMN IF NOT EXISTS "publicToken" TEXT;

-- Backfill seguro sin requerir extensiones externas para clientes existentes sin token
UPDATE "Client"
SET "publicToken" = substr(
  md5("id" || random()::text || clock_timestamp()::text) ||
  md5(random()::text || "businessId" || "id"),
  1,
  24
)
WHERE "publicToken" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Client_publicToken_key"
  ON "Client" ("publicToken");

-- 3. Contadores históricos en LoyaltyPoint
ALTER TABLE "LoyaltyPoint"
  ADD COLUMN IF NOT EXISTS "totalStamps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "rewardsEarned" INTEGER NOT NULL DEFAULT 0;

-- 4. Liga opcional de cupón generado por lealtad a una clienta específica
ALTER TABLE "Coupon"
  ADD COLUMN IF NOT EXISTS "clientId" TEXT;

DO $$ BEGIN
  ALTER TABLE "Coupon"
    ADD CONSTRAINT "Coupon_clientId_fkey"
    FOREIGN KEY ("clientId") REFERENCES "Client"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "Coupon_businessId_clientId_idx"
  ON "Coupon" ("businessId", "clientId")
  WHERE "clientId" IS NOT NULL;
