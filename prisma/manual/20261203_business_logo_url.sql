-- Logos dinámicos por salón (sin requerir git push por cada salón nuevo).
-- Soporta tanto URL HTTPS (Cloudflare R2 / Vercel Blob / Supabase Storage)
-- como imagen optimizada almacenada directo y servida en /api/public/logo.
-- Migración aditiva e idempotente.

ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "logoUrl" TEXT;
