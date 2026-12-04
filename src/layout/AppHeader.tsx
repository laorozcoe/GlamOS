"use client";
import { ThemeToggleButton } from "@/components/common/ThemeToggleButton";
import NotificationDropdown from "@/components/header/NotificationDropdown";
import UserDropdown from "@/components/header/UserDropdown";
import { useSidebar } from "@/context/SidebarContext";
import { useBusiness } from "@/context/BusinessContext";
import { usePathname } from "next/navigation";
import React, { useState } from "react";
import { usePrinter } from "@/hooks/usePrinter";
import { PrinterStatus } from "@/components/Print/PrinterStatus";
import { ShoppingBag, Menu, HelpCircle } from "lucide-react";
import Link from "next/link";
import { DirectSaleModal } from "@/components/sales/DirectSaleModal";
import { useSession } from "@/lib/auth-client";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Resumen",
  "/calendar": "Agenda",
  "/retoques": "Retoques",
  "/customers": "Clientes",
  "/sales": "Ventas",
  "/dinero": "Dinero",
  "/dinero/reparto": "Socias",
  "/dinero/gastos": "Gastos",
  "/dinero/depositos": "Depósitos MP",
  "/payroll": "Nómina",
  "/payroll/asistencia": "Asistencia",
  "/payroll/bonos": "Bonos",
  "/employees": "Empleados",
  "/permissions": "Permisos",
  "/services": "Servicios",
  "/products": "Productos",
  "/coupons": "Cupones",
  "/promotions": "Promociones",
  "/reports": "Reportes",
  "/cashClose": "Corte de Caja",
  "/settings": "Configuración",
  "/avisos": "Avisos",
  "/ayuda": "Ayuda",
  "/superadmin": "SuperAdmin",
  "/profile": "Mi Perfil",
};

const AppHeader: React.FC = () => {
  const [isDirectSaleOpen, setIsDirectSaleOpen] = useState(false);

  const pathname = usePathname();
  const business = useBusiness();
  const { data: session } = useSession();
  const { toggleSidebar, toggleMobileSidebar } = useSidebar();
  const { status, connect, openDrawer } = usePrinter();

  const role =
    (session?.session as { role?: string } | undefined)?.role || "EMPLOYEE";
  const canSell = role === "ADMIN" || role === "RECEPTION";

  const handleToggle = () => {
    if (window.innerWidth >= 1024) {
      toggleSidebar();
    } else {
      toggleMobileSidebar();
    }
  };

  const pageTitle = ROUTE_TITLES[pathname] || business?.name || "GlamOS";

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between h-14 lg:h-16 px-3 sm:px-4 lg:px-6 gap-2">
          {/* Izquierda: toggle sidebar + título actual en móvil */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              className="flex items-center justify-center w-11 h-11 text-gray-600 rounded-xl hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 lg:border lg:border-gray-200 lg:dark:border-gray-800 shrink-0"
              onClick={handleToggle}
              aria-label="Abrir menú"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0 lg:hidden">
              <p className="text-base font-bold text-gray-900 dark:text-white truncate leading-tight">
                {pageTitle}
              </p>
              {business?.name && pageTitle !== business.name && (
                <p className="text-[11px] text-gray-400 dark:text-gray-500 truncate leading-tight">
                  {business.name}
                </p>
              )}
            </div>

            {/* En escritorio mostramos estado de impresora si el navegador soporta WebUSB */}
            <PrinterStatus status={status} onConnect={connect} openDrawer={openDrawer} />
          </div>

          {/* Derecha: siempre visibles en una sola fila (sin botón ... escondido) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Venta Rápida en escritorio (en móvil vive en el botón central + de BottomNav) */}
            {canSell && (
              <button
                type="button"
                onClick={() => setIsDirectSaleOpen(true)}
                className="hidden lg:inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-900/30 dark:text-brand-300 dark:hover:bg-brand-900/50 text-sm font-semibold transition-colors"
                aria-label="Venta Directa"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Venta Rápida</span>
              </button>
            )}

            <Link
              href="/ayuda"
              title="Centro de Ayuda y Manual"
              aria-label="Centro de Ayuda"
              className="flex items-center justify-center w-10 h-10 rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white transition-colors"
            >
              <HelpCircle size={20} />
            </Link>

            <ThemeToggleButton />

            {/* Campana de Avisos SIEMPRE visible en móvil y escritorio */}
            <NotificationDropdown />

            <UserDropdown />
          </div>
        </div>
      </header>

      <DirectSaleModal
        isOpen={isDirectSaleOpen}
        onClose={() => setIsDirectSaleOpen(false)}
      />
    </>
  );
};

export default AppHeader;
