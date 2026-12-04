"use client";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useSidebar } from "../context/SidebarContext";
import {
  BoxCubeIcon,
  CalenderIcon,
  ChevronDownIcon,
  GridIcon,
  HorizontaLDots,
  ListIcon,
  PageIcon,
  PieChartIcon,
  PlugInIcon,
  TableIcon,
  UserCircleIcon,
} from "../icons/index";
import { useBusiness } from "@/context/BusinessContext";
import { Sparkles, BadgeDollarSign, ShieldCheck, Settings, Tag, Scissors, ShoppingBag, Users, Wallet, Coins, Home, Calculator, Bell, X, RefreshCw, HelpCircle, Crown } from 'lucide-react';
import { useSession } from "@/lib/auth-client";
import { isCurrentUserSuperAdmin } from "@/app/(admin)/(others-pages)/superadmin/actions";

type NavItem = {
  name: string;
  icon: React.ReactNode;
  path?: string;
  adminOnly?: boolean;
  receptionOrAdminOnly?: boolean;
  superAdminOnly?: boolean;
  subItems?: { name: string; path: string; pro?: boolean; new?: boolean, icon: React.ReactNode; adminOnly?: boolean; receptionOrAdminOnly?: boolean }[];
};

const navItems: NavItem[] = [
  {
    icon: <Home size={20} />,
    name: "Inicio",
    path: "/",
    receptionOrAdminOnly: true,
  },
  {
    icon: <CalenderIcon />,
    name: "Agenda",
    path: "/calendar",
  },
  {
    icon: <RefreshCw size={20} />,
    name: "Retoques",
    path: "/retoques",
  },
  {
    icon: <Calculator size={20} />,
    name: "Corte de Caja",
    path: "/cashClose",
    receptionOrAdminOnly: true,
  },
  {
    icon: <Bell size={20} />,
    name: "Avisos",
    path: "/avisos",
  },
  {
    icon: <BadgeDollarSign />,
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
  {
    // Ingresos, gastos y utilidad. "Liquidaciones" vive aqui dentro como
    // "Depositos MP": el nombre no decia lo que era y solo sirve al salon
    // que cobra con terminal de MercadoPago.
    icon: <Coins />,
    name: "Dinero",
    path: "/dinero",
    adminOnly: true,
  },

  {
    // La nomina, la asistencia que la alimenta y los bonos que la componen
    // eran tres entradas sueltas en niveles distintos del menu. Asistencia y
    // Bonos son ahora pestanas dentro de Nomina.
    name: "Personal",
    icon: <Users />,
    adminOnly: true,
    subItems: [
      {
        icon: <Wallet size={20} />,
        name: "Nómina",
        path: "/payroll",
        adminOnly: true,
      },
      {
        icon: <UserCircleIcon />,
        name: "Empleados",
        path: "/employees",
        adminOnly: true,
      },
      {
        icon: <ShieldCheck size={18} />,
        name: "Permisos y Roles",
        path: "/permissions",
        adminOnly: true,
      },
    ],
  },
  {
    icon: <Settings />,
    name: "Configuración",
    path: "/settings",
    adminOnly: true,
  },
  {
    name: "Catalogos",
    icon: <ListIcon />,
    receptionOrAdminOnly: true,
    subItems: [
      {
        icon: <Scissors size={20} />,
        name: "Servicios",
        path: "/services",
        adminOnly: true, // Por lo general esto es admin
      },
      {
        icon: <ShoppingBag size={20} />,
        name: "Productos",
        path: "/products",
        adminOnly: true,
      },
      {
        icon: <UserCircleIcon />,
        name: "Clientes",
        path: "/customers",
        receptionOrAdminOnly: true,
      },
      {
        icon: <Tag size={18} />,
        name: "Cupones",
        path: "/coupons",
        adminOnly: true,
      },
      {
        icon: <Sparkles size={18} />,
        name: "Promociones",
        path: "/promotions",
        adminOnly: true,
      },
    ],
  },
  {
    icon: <HelpCircle size={20} />,
    name: "Ayuda",
    path: "/ayuda",
  },
  {
    icon: <Crown size={20} />,
    name: "SuperAdmin",
    path: "/superadmin",
    superAdminOnly: true,
  },
];

const othersItems: NavItem[] = [];

const AppSidebar: React.FC = () => {
  const { isExpanded, isMobileOpen, isHovered, setIsHovered, toggleMobileSidebar } = useSidebar();
  const pathname = usePathname();
  const business = useBusiness();
  const { data: session } = useSession();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    isCurrentUserSuperAdmin().then(setIsSuperAdmin).catch(() => {});
  }, []);

  // El rol es de la membresía en este salón y viaja en la sesión, no en el
  // usuario: la misma persona puede ser ADMIN aquí y EMPLOYEE en otro salón.
  const role = (session?.session as { role?: string } | undefined)?.role || "EMPLOYEE";
  const isAdmin = role === "ADMIN";
  const isReceptionOrAdmin = role === "RECEPTION" || role === "ADMIN";

  // Filter items logic
  const filteredNavItems = navItems.map(nav => {
    // If it's a menu with sub-items, filter sub-items first
    if (nav.subItems) {
      const filteredSubItems = nav.subItems.filter(sub => {
        if (sub.adminOnly && !isAdmin) return false;
        if (sub.receptionOrAdminOnly && !isReceptionOrAdmin) return false;
        return true;
      });
      return { ...nav, subItems: filteredSubItems };
    }
    return nav;
  }).filter(nav => {
    // Filter root-level items
    if (nav.superAdminOnly && !isSuperAdmin) return false;
    if (nav.adminOnly && !isAdmin) return false;
    if (nav.receptionOrAdminOnly && !isReceptionOrAdmin) return false;
    // Hide menus that have subItems but all were filtered out
    if (nav.subItems && nav.subItems.length === 0) return false;
    return true;
  });

  const renderMenuItems = (
    itemsToRender: NavItem[],
    menuType: "main" | "others"
  ) => (
    <ul className="flex flex-col gap-4">
      {itemsToRender.map((nav, index) => (
        <li key={nav.name}>
          {nav.subItems ? (
            <button
              onClick={() => handleSubmenuToggle(index, menuType)}
              className={`menu-item group  ${openSubmenu?.type === menuType && openSubmenu?.index === index
                ? "menu-item-active"
                : "menu-item-inactive"
                } cursor-pointer ${!isExpanded && !isHovered
                  ? "lg:justify-center"
                  : "lg:justify-start"
                }`}
            >
              <span
                className={` ${openSubmenu?.type === menuType && openSubmenu?.index === index
                  ? "menu-item-icon-active"
                  : "menu-item-icon-inactive"
                  }`}
              >
                {nav.icon}
              </span>
              {(isExpanded || isHovered || isMobileOpen) && (
                <span className={`menu-item-text`}>{nav.name}</span>
              )}
              {(isExpanded || isHovered || isMobileOpen) && (
                <ChevronDownIcon
                  className={`ml-auto w-5 h-5 transition-transform duration-200  ${openSubmenu?.type === menuType &&
                    openSubmenu?.index === index
                    ? "rotate-180 text-brand-500"
                    : ""
                    }`}
                />
              )}
            </button>
          ) : (
            nav.path && (
              <Link
                href={nav.path}
                className={`menu-item group ${isActive(nav.path) ? "menu-item-active" : "menu-item-inactive"
                  }`}
                onClick={() => {
                  if (isMobileOpen) toggleMobileSidebar()
                  // Si tienes una función específica para cerrar, úsala aquí
                  // Ejemplo: setIsMobileOpen(false) o toggleSidebar()
                  // if (isMobileOpen) setIsMobileOpen(false); 
                }}
              >
                <span
                  className={`${isActive(nav.path)
                    ? "menu-item-icon-active"
                    : "menu-item-icon-inactive"
                    }`}
                >
                  {nav.icon}
                </span>
                {(isExpanded || isHovered || isMobileOpen) && (
                  <span className={`menu-item-text`}>{nav.name}</span>
                )}
              </Link>
            )
          )}
          {nav.subItems && (isExpanded || isHovered || isMobileOpen) && (
            <div
              ref={(el) => {
                subMenuRefs.current[`${menuType}-${index}`] = el;
              }}
              className="overflow-hidden transition-all duration-300"
              style={{
                height:
                  openSubmenu?.type === menuType && openSubmenu?.index === index
                    ? `${subMenuHeight[`${menuType}-${index}`]}px`
                    : "0px",
              }}
            >
              <ul className="mt-2 space-y-1 ml-9">
                {nav.subItems.map((subItem) => (
                  <li key={subItem.name}>
                    <Link
                      onClick={() => {
                        if (isMobileOpen) toggleMobileSidebar()
                        // Si tienes una función específica para cerrar, úsala aquí
                        // Ejemplo: setIsMobileOpen(false) o toggleSidebar()
                        // if (isMobileOpen) setIsMobileOpen(false); 
                      }}
                      href={subItem.path}
                      className={`menu-dropdown-item ${isActive(subItem.path)
                        ? "menu-dropdown-item-active"
                        : "menu-dropdown-item-inactive"
                        }`}
                    >
                      {subItem.icon}
                      {subItem.name}
                      <span className="flex items-center gap-1 ml-auto">
                        {subItem.new && (
                          <span
                            className={`ml-auto ${isActive(subItem.path)
                              ? "menu-dropdown-badge-active"
                              : "menu-dropdown-badge-inactive"
                              } menu-dropdown-badge `}
                          >
                            new
                          </span>
                        )}
                        {subItem.pro && (
                          <span
                            className={`ml-auto ${isActive(subItem.path)
                              ? "menu-dropdown-badge-active"
                              : "menu-dropdown-badge-inactive"
                              } menu-dropdown-badge `}
                          >
                            pro
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
      ))}
    </ul>
  );

  const [subMenuHeight, setSubMenuHeight] = useState<Record<string, number>>(
    {}
  );
  const subMenuRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Coincide tambien con las rutas hijas: /payroll/asistencia y /payroll/bonos
  // son pestanas de Nomina, y con igualdad exacta el menu se cerraba y no
  // marcaba nada al entrar en ellas.
  const isActive = (path: string) =>
    path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);

  const getMatchedSubmenu = (): { type: "main" | "others"; index: number } | null => {
    for (const menuType of ["main", "others"] as const) {
      const items = menuType === "main" ? filteredNavItems : othersItems;
      for (let i = 0; i < items.length; i++) {
        if (items[i].subItems?.some((sub) => pathname === sub.path || pathname.startsWith(`${sub.path}/`))) {
          return { type: menuType, index: i };
        }
      }
    }
    return null;
  };

  const matchedSubmenu = getMatchedSubmenu();

  const [openSubmenu, setOpenSubmenu] = useState(matchedSubmenu);
  const [prevPathname, setPrevPathname] = useState(pathname);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setOpenSubmenu(matchedSubmenu);
  }

  useEffect(() => {
    // Set the height of the submenu items when the submenu is opened
    if (openSubmenu !== null) {
      const key = `${openSubmenu.type}-${openSubmenu.index}`;
      if (subMenuRefs.current[key]) {
        setSubMenuHeight((prevHeights) => ({
          ...prevHeights,
          [key]: subMenuRefs.current[key]?.scrollHeight || 0,
        }));
      }
    }
  }, [openSubmenu]);

  const handleSubmenuToggle = (index: number, menuType: "main" | "others") => {
    setOpenSubmenu((prevOpenSubmenu) => {
      if (
        prevOpenSubmenu &&
        prevOpenSubmenu.type === menuType &&
        prevOpenSubmenu.index === index
      ) {
        return null;
      }
      return { type: menuType, index };
    });
  };

  return (
    <aside
      className={`fixed top-0 left-0 flex flex-col px-5 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-900 h-dvh pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-transform duration-300 ease-in-out z-[9995] lg:z-50 border-r border-gray-200 shadow-2xl lg:shadow-none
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
        className={`py-3 shrink-0 flex items-center gap-2 ${!isExpanded && !isHovered && !isMobileOpen ? "lg:justify-center" : "justify-between"
          }`}
      >
        <Link
          href="/"
          onClick={() => { if (isMobileOpen) toggleMobileSidebar(); }}
          className="flex flex-1 min-w-0 justify-center lg:justify-center"
        >
          {isExpanded || isHovered || isMobileOpen ? (
            <div className="flex w-full justify-start lg:justify-center">
              <Image
                className="dark:hidden object-contain"
                src={`/${business?.slug}/logo.png`}
                alt="Logo"
                width={120}
                height={36}
              />
              <Image
                className="hidden dark:block object-contain"
                src={`/${business?.slug}/logo.png`}
                alt="Logo"
                width={120}
                height={36}
              />
            </div>
          ) : (
            <div className="flex w-full justify-center">
              <Image
                src={`/${business?.slug}/logo.png`}
                alt="Logo"
                width={32}
                height={32}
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
        <nav className="mb-6">
          <div className="flex flex-col gap-4">
            <div>
              <h2
                className={`mb-4 text-xs uppercase flex leading-[20px] text-gray-400 ${!isExpanded && !isHovered
                  ? "lg:justify-center"
                  : "justify-start"
                  }`}
              >
                {isExpanded || isHovered || isMobileOpen ? (
                  "Menu"
                ) : (
                  <HorizontaLDots />
                )}
              </h2>
              {renderMenuItems(filteredNavItems, "main")}
            </div>

            {/* <div className="">
              <h2
                className={`mb-4 text-xs uppercase flex leading-[20px] text-gray-400 ${!isExpanded && !isHovered
                  ? "lg:justify-center"
                  : "justify-start"
                  }`}
              >
                {isExpanded || isHovered || isMobileOpen ? (
                  "Others"
                ) : (
                  <HorizontaLDots />
                )}
              </h2>
              {renderMenuItems(othersItems, "others")}
            </div> */}
          </div>
        </nav>
        {/* {isExpanded || isHovered || isMobileOpen ? <SidebarWidget /> : null} */}
      </div>
    </aside>
  );
};

export default AppSidebar;
