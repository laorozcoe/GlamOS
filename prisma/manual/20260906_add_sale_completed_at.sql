-- Cuando se gano la venta, que no es cuando se creo
--
-- Una venta abierta por un anticipo se crea el dia que se agenda y se cierra
-- el dia del servicio, que puede ser semanas despues. `createdAt` guarda el
-- primero, asi que los reportes contaban el ingreso en la semana equivocada:
-- la de la reserva.
--
-- `completedAt` marca cuando se dio el servicio y se cobro. Es la fecha con
-- la que un ingreso debe contarse.
--
-- Migracion ADITIVA. Las ventas existentes se rellenan con su createdAt, que
-- para ellas es correcto: se creaban y cerraban el mismo dia.
--
-- Aplicar:
--
--   node scripts/aplicar-sql.cjs prisma/manual/20260906_add_sale_completed_at.sql
--   node scripts/aplicar-sql.cjs prisma/manual/20260906_add_sale_completed_at.sql --aplicar
--
-- Despues: npx prisma generate

ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);

-- Solo la primera vez: hasta hoy toda venta COMPLETED se cerro el dia que se
-- creo, asi que su createdAt ES su fecha de cobro.
UPDATE "Sale"
   SET "completedAt" = "createdAt"
 WHERE "completedAt" IS NULL
   AND "status" = 'COMPLETED';

CREATE INDEX IF NOT EXISTS "Sale_businessId_completedAt_idx"
  ON "Sale" ("businessId", "completedAt");
