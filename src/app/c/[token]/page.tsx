import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getBusiness } from "@/lib/getBusiness";
import { getClientLoyaltyProfile } from "@/lib/loyalty";
import ClientProfileView from "./ClientProfileView";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const business = await getBusiness();
  const name = business?.name || "GlamOS";
  return {
    title: `Mi Tarjeta de Lealtad · ${name}`,
    description: `Consulta tus sellos, premios y próximas citas en ${name}.`,
  };
}

export default async function ClientLoyaltyPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const business = await getBusiness();
  const profile = business ? await getClientLoyaltyProfile(business.id, token) : null;

  if (!profile) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-gray-50 p-6 text-center dark:bg-gray-950">
        <div className="max-w-sm rounded-3xl border border-gray-200 bg-white p-8 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h1 className="text-lg font-extrabold text-gray-900 dark:text-white">
            Enlace no disponible
          </h1>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            Esta tarjeta personal no se encontró en este salón. Pide tu enlace actualizado en recepción o agenda tu cita en línea.
          </p>
          <Link
            href="/agendar"
            className="mt-5 inline-flex w-full items-center justify-center rounded-2xl bg-brand-600 px-5 py-3 text-sm font-bold text-white hover:bg-brand-700"
          >
            Agendar cita en línea
          </Link>
        </div>
      </main>
    );
  }

  return <ClientProfileView profile={profile} />;
}
