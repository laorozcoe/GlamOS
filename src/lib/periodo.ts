/**
 * El periodo de nómina y rangos financieros de un salón en hora de México (America/Mexico_City, UTC-6).
 *
 * Todo lo que corte por día o por semana (dinero, reparto, nómina, bonos, corte de caja)
 * usa estas funciones para que en producción (Vercel en UTC) y en desarrollo local
 * el inicio (00:00:00.000-06:00) y fin (23:59:59.999-06:00) sean exactamente los mismos.
 */

const MX_TZ = "America/Mexico_City";

/** Convierte un Date a "YYYY-MM-DD" en calendario de Ciudad de México. */
export function aTextoFecha(fecha: Date): string {
  return fecha.toLocaleDateString("en-CA", { timeZone: MX_TZ });
}

/** "YYYY-MM-DD" → Date en 00:00:00.000 hora de Ciudad de México (UTC-6). */
export function deTextoFecha(texto: string): Date {
  const clean = String(texto || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return new Date(`${clean}T00:00:00.000-06:00`);
  }
  const [y, m, d] = clean.split("-").map(Number);
  const yy = String(y || new Date().getUTCFullYear()).padStart(4, "0");
  const mm = String(m || 1).padStart(2, "0");
  const dd = String(d || 1).padStart(2, "0");
  return new Date(`${yy}-${mm}-${dd}T00:00:00.000-06:00`);
}

/** "YYYY-MM-DD" → Date en 23:59:59.999 hora de Ciudad de México (UTC-6). */
export function finDeDiaMx(texto: string): Date {
  const clean = String(texto || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return new Date(`${clean}T23:59:59.999-06:00`);
  }
  const inicio = deTextoFecha(texto);
  return new Date(inicio.getTime() + 86400000 - 1);
}

/**
 * La semana que contiene `fecha`, empezando en `diaDeCorte` (0 = domingo),
 * calculada en calendario de Ciudad de México.
 *
 * `inicio` queda a las 00:00:00.000-06:00 y `fin` a las 23:59:59.999-06:00 del séptimo día.
 */
export function rangoSemana(fecha: Date, diaDeCorte: number) {
  const corte = ((diaDeCorte % 7) + 7) % 7;
  const ymd = aTextoFecha(fecha);
  const [y, m, d] = ymd.split("-").map(Number);

  // Mediodía UTC evita cualquier desfase al calcular el día de semana del calendario MX
  const refNoonUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = refNoonUtc.getUTCDay();
  const retroceso = (dow - corte + 7) % 7;

  const startNoonUtc = new Date(refNoonUtc.getTime() - retroceso * 86400000);
  const endNoonUtc = new Date(startNoonUtc.getTime() + 6 * 86400000);

  const inicioYmd = startNoonUtc.toISOString().slice(0, 10);
  const finYmd = endNoonUtc.toISOString().slice(0, 10);

  return {
    inicio: deTextoFecha(inicioYmd),
    fin: finDeDiaMx(finYmd),
  };
}
