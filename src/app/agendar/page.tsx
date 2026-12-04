import React from "react";
import type { Metadata } from "next";
import { getBusiness } from "@/lib/getBusiness";
import { getPublicBookingConfig, mxTodayYmd } from "@/lib/publicBooking";
import AgendarClient from "./AgendarClient";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const business = await getBusiness();
  const name = business?.name || "GlamOS";
  return {
    title: `Agendar cita · ${name}`,
    description: `Reserva tu cita en línea en ${name} en pocos segundos.`,
  };
}

export default async function AgendarPage() {
  const business = await getBusiness();
  const config = business ? await getPublicBookingConfig(business.id) : null;
  const todayYmd = mxTodayYmd();

  if (!config) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-gray-50 p-6 text-center dark:bg-gray-950">
        <div className="max-w-sm rounded-2xl border border-gray-200 bg-white p-8 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h1 className="text-lg font-bold text-gray-900 dark:text-white">
            Salón no encontrado
          </h1>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            Verifica que el enlace de agendamiento sea correcto.
          </p>
        </div>
      </main>
    );
  }

  return <AgendarClient initialConfig={config} todayYmd={todayYmd} />;
}
