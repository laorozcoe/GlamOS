-- Campana de avisos (bloque 1 del roadmap)
--
-- Migracion ADITIVA: crea un tipo y una tabla nuevos. No toca ni un dato
-- existente, y el codigo anterior sigue funcionando sin esta tabla.
--
-- Aplicar desde la raiz del proyecto:
--
--   node scripts/aplicar-sql.cjs prisma/manual/20260906_add_notifications.sql
--   node scripts/aplicar-sql.cjs prisma/manual/20260906_add_notifications.sql --aplicar
--
-- Sin --aplicar solo informa. DESPUES de aplicar corre `npx prisma generate`,
-- nunca antes.

-- El color de la campana sale de aqui. Cuatro y no mas: si cada funcion nueva
-- agrega su propio tipo, en un ano la campana es un arcoiris que nadie lee.
--   SOLICITUD  algo espera TU respuesta (vacaciones, servicio extra)   ambar
--   ALERTA     algo salio mal y hay que verlo (cobro fallido)           rojo
--   AVISO      alguien te esta informando (mensaje del dueno)           azul
--   SISTEMA    lo genero GlamOS solo (nomina lista, corte cerrado)      gris
DO $$
BEGIN
  CREATE TYPE "NotificationKind" AS ENUM ('SOLICITUD', 'ALERTA', 'AVISO', 'SISTEMA');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

-- Un renglon POR DESTINATARIO, no uno por evento.
--
-- La alternativa era un aviso y una tabla aparte de "quien ya lo leyo". Se
-- descarto: un salon tiene diez empleadas, no diez mil, y con un renglon por
-- persona el "no leidos" es un COUNT con WHERE en vez de un LEFT JOIN, y
-- marcar leido es un UPDATE de una fila. `groupId` mantiene unido lo que
-- nacio de un mismo evento, para poder borrar o editar el aviso completo.
CREATE TABLE IF NOT EXISTS "Notification" (
  "id"          TEXT PRIMARY KEY,
  "businessId"  TEXT NOT NULL,
  "employeeId"  TEXT NOT NULL,
  "kind"        "NotificationKind" NOT NULL DEFAULT 'AVISO',
  "title"       TEXT NOT NULL,
  "body"        TEXT,
  -- A donde lleva el clic. Relativa ("/payroll"), nunca absoluta: cada salon
  -- vive en su propio dominio.
  "href"        TEXT,
  -- Que lo origino, para poder encontrarlo despues y no duplicarlo:
  -- sourceType 'AppointmentServiceRequest' + sourceId <id de la solicitud>.
  "sourceType"  TEXT,
  "sourceId"    TEXT,
  -- Une los renglones que nacieron del mismo evento.
  "groupId"     TEXT,
  "readAt"      TIMESTAMP(3),
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Notification_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE,
  CONSTRAINT "Notification_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE
);

-- La consulta de la campana: los de esta persona, los no leidos primero.
CREATE INDEX IF NOT EXISTS "Notification_employeeId_readAt_createdAt_idx"
  ON "Notification" ("employeeId", "readAt", "createdAt" DESC);

-- Para no crear dos veces el aviso de la misma solicitud.
CREATE INDEX IF NOT EXISTS "Notification_businessId_sourceType_sourceId_idx"
  ON "Notification" ("businessId", "sourceType", "sourceId");
