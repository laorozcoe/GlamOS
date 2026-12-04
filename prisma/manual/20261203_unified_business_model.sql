-- Modelo unificado de negocio (Empleadas, Renta por Silla y Copropietarias)
--
-- Etapa D del plan. En lugar de crear "tipos de salon" rigidos, el esquema
-- vive en cada integrante (Employee) para soportar cualquier combinacion:
--   - EMPLOYEE:     sueldo base + comision + bonos (nomina actual)
--   - CHAIR_RENTAL: 100% de sus servicios netos menos cuota/porcentaje de silla
--   - PARTNER:      100% de sus servicios netos menos su % de gastos compartidos
--
-- Ademas:
--   - PaymentTerminal.employeeId: asigna una terminal MP a una especialista/socia
--     (preseleccion automatica al cobrar y conciliacion directa).
--   - Expense.paidByEmployeeId + Expense.scope: distingue gastos compartidos del
--     local vs personales, y quien pago de su bolsa cuando source = OWNER.
--   - Business.productRevenuePool: define si la venta de productos de mostrador
--     va al fondo comun (SHARED_POOL, default) o a quien la vendio (SELLER).
--
-- Migracion 100% ADITIVA e idempotente. Ningun salon actual cambia su conducta.
--
-- Aplicar:
--   node scripts/aplicar-sql.cjs prisma/manual/20261203_unified_business_model.sql --aplicar
--   .\node_modules\.bin\prisma.cmd generate

DO $$
BEGIN
  CREATE TYPE "CompensationType" AS ENUM ('EMPLOYEE', 'CHAIR_RENTAL', 'PARTNER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE TYPE "RentPeriod" AS ENUM ('WEEKLY', 'BIWEEKLY', 'MONTHLY');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE TYPE "ProductRevenuePool" AS ENUM ('SHARED_POOL', 'SELLER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE TYPE "ExpenseScope" AS ENUM ('SHARED', 'PERSONAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

-- 1. Business: destino de ingresos por productos de mostrador
ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "productRevenuePool" "ProductRevenuePool" NOT NULL DEFAULT 'SHARED_POOL';

-- 2. Employee: esquema de colaboracion y parametros de socia / renta por silla
ALTER TABLE "Employee"
  ADD COLUMN IF NOT EXISTS "compensationType" "CompensationType" NOT NULL DEFAULT 'EMPLOYEE',
  ADD COLUMN IF NOT EXISTS "partnerShare" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "chairRentAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "chairRentPeriod" "RentPeriod" NOT NULL DEFAULT 'WEEKLY',
  ADD COLUMN IF NOT EXISTS "chairRentPercent" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- 3. PaymentTerminal: terminal asignada opcionalmente a una especialista/socia
ALTER TABLE "PaymentTerminal"
  ADD COLUMN IF NOT EXISTS "employeeId" TEXT;

CREATE INDEX IF NOT EXISTS "PaymentTerminal_businessId_employeeId_idx"
  ON "PaymentTerminal" ("businessId", "employeeId");

-- 4. Expense: alcance (compartido vs personal) y quien lo pago de su bolsa
ALTER TABLE "Expense"
  ADD COLUMN IF NOT EXISTS "scope" "ExpenseScope" NOT NULL DEFAULT 'SHARED',
  ADD COLUMN IF NOT EXISTS "paidByEmployeeId" TEXT;

CREATE INDEX IF NOT EXISTS "Expense_businessId_paidByEmployeeId_idx"
  ON "Expense" ("businessId", "paidByEmployeeId");

-- 5. Llaves foraneas con ON DELETE SET NULL (sin romper historial)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaymentTerminal_employeeId_fkey') THEN
    ALTER TABLE "PaymentTerminal" ADD CONSTRAINT "PaymentTerminal_employeeId_fkey"
      FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Expense_paidByEmployeeId_fkey') THEN
    ALTER TABLE "Expense" ADD CONSTRAINT "Expense_paidByEmployeeId_fkey"
      FOREIGN KEY ("paidByEmployeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;
