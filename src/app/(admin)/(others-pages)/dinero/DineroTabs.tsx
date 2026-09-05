"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PieChart, Receipt, Landmark } from "lucide-react";

const PESTANAS = [
  { href: "/dinero", label: "Resumen", icono: <PieChart className="size-4" /> },
  { href: "/dinero/gastos", label: "Gastos", icono: <Receipt className="size-4" /> },
  { href: "/dinero/depositos", label: "Depósitos MP", icono: <Landmark className="size-4" /> },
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
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <nav className="flex w-max min-w-full gap-1 rounded-xl bg-gray-100 p-1 dark:bg-white/5">
        {PESTANAS.map((p) => {
          const activa = pathname === p.href;
          return (
            <Link
              key={p.href}
              href={p.href}
              aria-current={activa ? "page" : undefined}
              className={`flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors ${
                activa
                  ? "bg-white text-gray-900 shadow-theme-xs dark:bg-white/10 dark:text-white"
                  : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white"
              }`}
            >
              {p.icono}
              {p.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
