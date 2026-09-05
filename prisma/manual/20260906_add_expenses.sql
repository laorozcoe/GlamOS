-- Gastos del salon
--
-- Bloque "Dinero" del plan. Hasta ahora los reportes decian cuanto se vendio;
-- con esto pueden decir cuanto se gano.
--
-- Migracion ADITIVA: un tipo y tres tablas nuevas. Ninguna tabla existente se
-- toca, y el corte de caja NO cambia: por decision del salon, los gastos van
-- aparte del corte aunque se paguen del cajon.
--
-- Aplicar:
--
--   node scripts/aplicar-sql.cjs prisma/manual/20260906_add_expenses.sql
--   node scripts/aplicar-sql.cjs prisma/manual/20260906_add_expenses.sql --aplicar
--
-- Despues: npx prisma generate

-- De donde salio el dinero. Se guarda desde el principio aunque hoy no afecte
-- al corte de caja: el dato es del gasto, no del reporte, y si manana se
-- decide descontar los de la caja, ya esta capturado hacia atras.
DO $$
BEGIN
  CREATE TYPE "ExpenseSource" AS ENUM ('CASH', 'BANK', 'OWNER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS "ExpenseCategory" (
  "id"         TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "name"       TEXT NOT NULL,
  "sortOrder"  INTEGER NOT NULL DEFAULT 0,
  "active"     BOOLEAN NOT NULL DEFAULT true,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExpenseCategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Expense" (
  "id"          TEXT NOT NULL,
  "businessId"  TEXT NOT NULL,
  "categoryId"  TEXT,
  "concept"     TEXT NOT NULL,
  "amount"      DOUBLE PRECISION NOT NULL DEFAULT 0,
  "date"        DATE NOT NULL,
  "source"      "ExpenseSource" NOT NULL DEFAULT 'CASH',
  "supplier"    TEXT,
  "invoiceRef"  TEXT,
  "notes"       TEXT,
  "createdById" TEXT,
  "active"      BOOLEAN NOT NULL DEFAULT true,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- Plantillas de los gastos que se repiten. NO generan nada solas: son un
-- atajo para capturar en un clic, ajustando el monto si cambio.
CREATE TABLE IF NOT EXISTS "ExpenseTemplate" (
  "id"         TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "categoryId" TEXT,
  "concept"    TEXT NOT NULL,
  "amount"     DOUBLE PRECISION NOT NULL DEFAULT 0,
  "source"     "ExpenseSource" NOT NULL DEFAULT 'CASH',
  "supplier"   TEXT,
  "active"     BOOLEAN NOT NULL DEFAULT true,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExpenseTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Expense_businessId_date_idx" ON "Expense" ("businessId", "date");
CREATE INDEX IF NOT EXISTS "ExpenseCategory_businessId_active_idx" ON "ExpenseCategory" ("businessId", "active");
CREATE INDEX IF NOT EXISTS "ExpenseTemplate_businessId_active_idx" ON "ExpenseTemplate" ("businessId", "active");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExpenseCategory_businessId_fkey') THEN
    ALTER TABLE "ExpenseCategory" ADD CONSTRAINT "ExpenseCategory_businessId_fkey"
      FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Expense_businessId_fkey') THEN
    ALTER TABLE "Expense" ADD CONSTRAINT "Expense_businessId_fkey"
      FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  -- La categoria se pone en NULL si se borra: un gasto sin categoria sigue
  -- siendo un gasto y no debe desaparecer del reporte.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Expense_categoryId_fkey') THEN
    ALTER TABLE "Expense" ADD CONSTRAINT "Expense_categoryId_fkey"
      FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Expense_createdById_fkey') THEN
    ALTER TABLE "Expense" ADD CONSTRAINT "Expense_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExpenseTemplate_businessId_fkey') THEN
    ALTER TABLE "ExpenseTemplate" ADD CONSTRAINT "ExpenseTemplate_businessId_fkey"
      FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ExpenseTemplate_categoryId_fkey') THEN
    ALTER TABLE "ExpenseTemplate" ADD CONSTRAINT "ExpenseTemplate_categoryId_fkey"
      FOREIGN KEY ("categoryId") REFERENCES "ExpenseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;
