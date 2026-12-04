"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSidebar } from "../context/SidebarContext";
import {
  CalenderIcon,
  HorizontaLDots,
  PieChartIcon,
  UserCircleIcon,
} from "../icons/index";
import { useBusiness } from "@/context/BusinessContext";
import { getBusinessLogoSrc } from "@/lib/businessLogo";
import {
  Sparkles,
  BadgeDollarSign,
  ShieldCheck,
  Settings,
  Tag,
  Scissors,
  ShoppingBag,
  Users,
  Wallet,
  Coins,
  Home,
  Calculator,
  Bell,
  X,
  RefreshCw,
  Crown,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { isCurrentUserSuperAdmin } from "@/app/(admin)/(others-pages)/superadmin/actions";

type NavItem = {
  name: string;
  icon: React.ReactNode;
  path: string;
  adminOnly?: boolean;
  receptionOrAdminOnly?: boolean;
  superAdminOnly?: boolean;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

const NAV_SECTIONS: NavSection[] = [
  {
    title: "Actividades",
    items: [
      {
        icon: <Home size={20} />,
        name: "Inicio",
        path: "/",
        receptionOrAdminOnly: true,
      },
      {
        icon: <CalenderIcon />,
        name: "Citas",
        path: "/calendar",
      },
      {
        icon: <Calculator size={20} />,
        name: "Corte de Caja",
        path: "/cashClose",
        receptionOrAdminOnly: true,
      },
      {
        icon: <Wallet size={20} />,
        name: "Nómina",
        path: "/payroll",
        adminOnly: true,
      },
      {
        icon: <RefreshCw size={20} />,
        name: "Retoques",
        path: "/retoques",
      },
      {
        icon: <Bell size={20} />,
        name: "Avisos",
        path: "/avisos",
      },
      {
        icon: <Tag size={19} />,
        name: "Cupones",
        path: "/coupons",
        adminOnly: true,
      },
      {
        icon: <Sparkles size={19} />,
        name: "Promociones",
        path: "/promotions",
        adminOnly: true,
      },
    ],
  },
  {
    title: "Reportes",
    items: [
      {
        icon: <Coins size={20} />,
        name: "Dinero",
        path: "/dinero",
        adminOnly: true,
      },
      {
        icon: <BadgeDollarSign size={20} />,
        name: "Historial Ventas",
        path: "/sales",
        adminOnly: true,
      },
      {
        icon: <PieChartIcon />,
        name: "Reportes",
        path: "/reports",
        adminOnly: true,
      },
    ],
  },
  {
    title: "Catálogos",
    items: [
      {
        icon: <UserCircleIcon />,
        name: "Clientes",
        path: "/customers",
        receptionOrAdminOnly: true,
      },
      {
        icon: <Scissors size={20} />,
        name: "Servicios",
        path: "/services",
        adminOnly: true,
      },
      {
        icon: <ShoppingBag size={20} />,
        name: "Productos",
        path: "/products",
        adminOnly: true,
      },
      {
        icon: <Users size={20} />,
        name: "Empleados",
        path: "/employees",
        adminOnly: true,
      },
      {
        icon: <ShieldCheck size={19} />,
        name: "Permisos y Roles",
        path: "/permissions",
        adminOnly: true,
      },
      {
        icon: <Settings size={20} />,
        name: "Configuración",
        path: "/settings",
        adminOnly: true,
      },
    ],
  },
  {
    title: "Plataforma",
    items: [
      {
        icon: <Crown size={20} />,
        name: "SuperAdmin",
        path: "/superadmin",
        superAdminOnly: true,
      },
    ],
  },
];

const AppSidebar: React.FC = () => {
  const { isExpanded, isMobileOpen, isHovered, setIsHovered, toggleMobileSidebar } = useSidebar();
  const pathname = usePathname();
  const business = useBusiness();
  const { data: session } = useSession();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    isCurrentUserSuperAdmin().then(setIsSuperAdmin).catch(() => {});
  }, []);

  const role = (session?.session as { role?: string } | undefined)?.role || "EMPLOYEE";
  const isAdmin = role === "ADMIN";
  const isReceptionOrAdmin = role === "RECEPTION" || role === "ADMIN";

  const showLabels = isExpanded || isHovered || isMobileOpen;

  const isActive = (path: string) =>
    path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);

  const visibleSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => {
      if (item.superAdminOnly && !isSuperAdmin) return false;
      if (item.adminOnly && !isAdmin) return false;
      if (item.receptionOrAdminOnly && !isReceptionOrAdmin) return false;
      return true;
    }),
  })).filter((section) => section.items.length > 0);

  return (
    <aside
      className={`fixed top-0 left-0 flex flex-col px-4 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-900 h-dvh pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-transform duration-300 ease-in-out z-[9995] lg:z-50 border-r border-gray-200 shadow-2xl lg:shadow-none
        ${isExpanded || isMobileOpen
          ? "w-[290px]"
          : isHovered
            ? "w-[290px]"
            : "w-[90px]"
        }
        ${isMobileOpen ? "translate-x-0" : "-translate-x-full"}
        lg:translate-x-0`}
      onMouseEnter={() => !isExpanded && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div
        className={`py-3 shrink-0 flex items-center gap-2 ${
          !showLabels ? "lg:justify-center" : "justify-between"
        }`}
      >
        <Link
          href="/"
          onClick={() => {
            if (isMobileOpen) toggleMobileSidebar();
          }}
          className="flex flex-1 min-w-0 justify-center lg:justify-center"
        >
          {showLabels ? (
            <div className="flex w-full items-center justify-start lg:justify-center">
              <img
                className="h-10 max-w-[160px] object-contain"
                src={getBusinessLogoSrc(business, "sidebar")}
                alt={business?.name || "Logo"}
              />
            </div>
          ) : (
            <div className="flex w-full justify-center">
              <img
                className="h-8 w-8 object-contain"
                src={getBusinessLogoSrc(business, "sidebar")}
                alt={business?.name || "Logo"}
              />
            </div>
          )}
        </Link>
        {isMobileOpen && (
          <button
            type="button"
            onClick={toggleMobileSidebar}
            aria-label="Cerrar menú"
            className="lg:hidden w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div
        className="flex flex-col flex-1 min-h-0 overflow-y-auto overscroll-contain duration-300 ease-linear no-scrollbar pb-6"
        style={{ touchAction: "pan-y" }}
      >
        <nav className="mb-6 flex flex-col gap-5">
          {visibleSections.map((section) => (
            <div key={section.title}>
              <h2
                className={`mb-2 px-2 text-[11px] font-bold uppercase tracking-wider flex leading-[20px] text-gray-400 dark:text-gray-500 ${
                  !showLabels ? "lg:justify-center" : "justify-start"
                }`}
              >
                {showLabels ? section.title : <HorizontaLDots />}
              </h2>

              <ul className="flex flex-col gap-1">
                {section.items.map((nav) => {
                  const active = isActive(nav.path);
                  return (
                    <li key={nav.path}>
                      <Link
                        href={nav.path}
                        title={!showLabels ? nav.name : undefined}
                        className={`menu-item group ${
                          active ? "menu-item-active" : "menu-item-inactive"
                        } ${!showLabels ? "lg:justify-center" : "lg:justify-start"}`}
                        onClick={() => {
                          if (isMobileOpen) toggleMobileSidebar();
                        }}
                      >
                        <span
                          className={
                            active ? "menu-item-icon-active" : "menu-item-icon-inactive"
                          }
                        >
                          {nav.icon}
                        </span>
                        {showLabels && <span className="menu-item-text">{nav.name}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </aside>
  );
};

export default AppSidebar;
