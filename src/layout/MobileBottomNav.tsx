"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Calendar,
  Plus,
  Users,
  Menu,
  Bell,
  User,
  ShoppingBag,
  CalendarPlus,
  Calculator,
  X,
} from "lucide-react";
import { useSidebar } from "@/context/SidebarContext";
import { useSession } from "@/lib/auth-client";
import { DirectSaleModal } from "@/components/sales/DirectSaleModal";

export default function MobileBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { isMobileOpen, toggleMobileSidebar } = useSidebar();
  const { data: session } = useSession();

  const [quickOpen, setQuickOpen] = useState(false);
  const [directSaleOpen, setDirectSaleOpen] = useState(false);

  const role =
    (session?.session as { role?: string } | undefined)?.role || "EMPLOYEE";
  const isStaffManager = role === "ADMIN" || role === "RECEPTION";

  const isActive = (path: string) =>
    path === "/"
      ? pathname === "/"
      : pathname === path || pathname.startsWith(`${path}/`);

  const handleQuickNewAppointment = () => {
    setQuickOpen(false);
    if (pathname === "/calendar") {
      window.dispatchEvent(new Event("app:newAppointment"));
    } else {
      router.push("/calendar?new=1");
    }
  };

  const handleQuickSale = () => {
    setQuickOpen(false);
    setDirectSaleOpen(true);
  };

  const handleQuickCashClose = () => {
    setQuickOpen(false);
    router.push("/cashClose");
  };

  return (
    <>
      <nav
        aria-label="Navegación principal móvil"
        className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-t border-gray-200 dark:border-gray-800 pb-[env(safe-area-inset-bottom)]"
      >
        {isStaffManager ? (
          <div className="grid grid-cols-5 items-center h-16 px-1">
            {/* Inicio */}
            <Link
              href="/"
              className={`flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl transition-colors ${
                isActive("/")
                  ? "text-brand-600 dark:text-brand-400 font-bold"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[11px] leading-tight">Inicio</span>
            </Link>

            {/* Agenda */}
            <Link
              href="/calendar"
              className={`flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl transition-colors ${
                isActive("/calendar")
                  ? "text-brand-600 dark:text-brand-400 font-bold"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              <Calendar className="w-5 h-5" />
              <span className="text-[11px] leading-tight">Agenda</span>
            </Link>

            {/* Botón central (+) Acción Rápida */}
            <div className="flex items-center justify-center">
              <button
                type="button"
                aria-label="Acción rápida"
                onClick={() => setQuickOpen(true)}
                className="w-12 h-12 -mt-4 rounded-2xl bg-brand-500 hover:bg-brand-600 active:scale-95 text-white shadow-lg shadow-brand-500/30 flex items-center justify-center transition-transform ring-4 ring-white dark:ring-gray-900"
              >
                <Plus className="w-6 h-6 stroke-[2.5]" />
              </button>
            </div>

            {/* Clientes */}
            <Link
              href="/customers"
              className={`flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl transition-colors ${
                isActive("/customers")
                  ? "text-brand-600 dark:text-brand-400 font-bold"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              <Users className="w-5 h-5" />
              <span className="text-[11px] leading-tight">Clientes</span>
            </Link>

            {/* Más (abre menú lateral completo) */}
            <button
              type="button"
              onClick={toggleMobileSidebar}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl transition-colors ${
                isMobileOpen
                  ? "text-brand-600 dark:text-brand-400 font-bold"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              <Menu className="w-5 h-5" />
              <span className="text-[11px] leading-tight">Más</span>
            </button>
          </div>
        ) : (
          /* Barra optimizada para EMPLOYEE (manicurista) */
          <div className="grid grid-cols-4 items-center h-16 px-2">
            <Link
              href="/calendar"
              className={`flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl transition-colors ${
                isActive("/calendar")
                  ? "text-brand-600 dark:text-brand-400 font-bold"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              <Calendar className="w-5 h-5" />
              <span className="text-[11px] leading-tight">Mi Agenda</span>
            </Link>

            <button
              type="button"
              onClick={handleQuickNewAppointment}
              className="flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl text-brand-600 dark:text-brand-400 font-bold"
            >
              <CalendarPlus className="w-5 h-5" />
              <span className="text-[11px] leading-tight">Nueva Cita</span>
            </button>

            <Link
              href="/avisos"
              className={`flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl transition-colors ${
                isActive("/avisos")
                  ? "text-brand-600 dark:text-brand-400 font-bold"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              <Bell className="w-5 h-5" />
              <span className="text-[11px] leading-tight">Avisos</span>
            </Link>

            <Link
              href="/profile"
              className={`flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl transition-colors ${
                isActive("/profile")
                  ? "text-brand-600 dark:text-brand-400 font-bold"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              <User className="w-5 h-5" />
              <span className="text-[11px] leading-tight">Perfil</span>
            </Link>
          </div>
        )}
      </nav>

      {/* Bottom Sheet de Acción Rápida (+) */}
      {quickOpen && (
        <div
          className="fixed inset-0 z-99999 flex items-end justify-center lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Acciones rápidas"
        >
          <div
            className="fixed inset-0 bg-gray-900/50 backdrop-blur-xs"
            onClick={() => setQuickOpen(false)}
          />
          <div className="relative z-10 w-full rounded-t-3xl bg-white dark:bg-gray-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl border-t border-gray-200 dark:border-gray-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">
                  Acción rápida
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Elige qué quieres hacer en 1 toque
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setQuickOpen(false)}
                className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleQuickNewAppointment}
                className="p-4 rounded-2xl border-2 border-brand-100 dark:border-brand-900/50 bg-brand-50/60 dark:bg-brand-900/20 text-left flex flex-col gap-2 active:scale-[0.98] transition-transform"
              >
                <span className="w-10 h-10 rounded-xl bg-brand-500 text-white flex items-center justify-center">
                  <CalendarPlus className="w-5 h-5" />
                </span>
                <div>
                  <p className="font-bold text-sm text-gray-900 dark:text-white">
                    Nueva Cita
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Agendar en agenda
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={handleQuickSale}
                className="p-4 rounded-2xl border-2 border-emerald-100 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-900/20 text-left flex flex-col gap-2 active:scale-[0.98] transition-transform"
              >
                <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5" />
                </span>
                <div>
                  <p className="font-bold text-sm text-gray-900 dark:text-white">
                    Venta Rápida
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Productos mostrador
                  </p>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={handleQuickCashClose}
              className="w-full min-h-12 px-4 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 flex items-center justify-between text-sm font-semibold text-gray-700 dark:text-gray-200 active:scale-[0.99] transition-transform"
            >
              <span className="flex items-center gap-2.5">
                <Calculator className="w-4 h-4 text-gray-500" />
                Ir a Corte de Caja
              </span>
              <span className="text-xs text-gray-400">→</span>
            </button>
          </div>
        </div>
      )}

      {/* Modal de Venta Rápida accesible desde la barra inferior */}
      <DirectSaleModal
        isOpen={directSaleOpen}
        onClose={() => setDirectSaleOpen(false)}
      />
    </>
  );
}
