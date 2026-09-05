import { redirect } from "next/navigation";

/**
 * "Liquidaciones" se mudo a Dinero → Depositos de MercadoPago. El nombre no
 * decia lo que era, y solo sirve al salon que cobra con terminal Point.
 * Esta ruta queda como redireccion: hay accesos directos guardados.
 */
export default function SettlementsRedirect() {
  redirect("/dinero/depositos");
}
