"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PieChart, Receipt, Landmark, Users } from "lucide-react";

const PESTANAS = [
  { href: "/dinero", label: "Resumen", shortLabel: "Resumen", icono: <PieChart className="size-4 shrink-0" /> },
  { href: "/dinero/reparto", label: "Socias / Renta", shortLabel: "Socias", icono: <Users className="size-4 shrink-0" /> },
  { href: "/dinero/gastos", label: "Gastos", shortLabel: "Gastos", icono: <Receipt className="size-4 shrink-0" /> },
  { href: "/dinero/depositos", label: "Depósitos MP", shortLabel: "Depósitos", icono: <Landmark className="size-4 shrink-0" /> },
];

/**
 * Lo que entra, lo que sale y lo que queda, en un solo lugar.
 *
 * "Depósitos MP" era "Liquidaciones" en el menú principal: el nombre no decía
 * lo que era y solo sirve al salón que cobra con terminal de MercadoPago.
 */
export default function DineroTabs() {
  const pathname = usePathname();

  return (
    <nav className="grid w-full grid-cols-4 gap-1 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
      {PESTANAS.map((p) => {
        const activa = pathname === p.href;
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={activa ? "page" : undefined}
            className={`flex min-h-11 flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 rounded-lg px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-sm font-semibold transition-colors ${
              activa
                ? "bg-white text-gray-900 shadow-theme-xs dark:bg-white/10 dark:text-white"
                : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
            }`}
          >
            {p.icono}
            <span className="truncate sm:hidden">{p.shortLabel}</span>
            <span className="hidden truncate sm:inline">{p.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
