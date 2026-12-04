"use client";
import { useState, useEffect } from "react";
import AppSidebar from "@/layout/AppSidebar";
import Backdrop from "@/layout/Backdrop";
import { useSidebar } from "@/context/SidebarContext";
import AppHeader from "@/layout/AppHeader";
import MobileBottomNav from "@/layout/MobileBottomNav";
import HelpAssistantWidget from "@/components/help/HelpAssistantWidget";
import PullToRefresh from "react-simple-pull-to-refresh";
import { usePathname, useRouter } from "next/navigation";
import { useBusiness } from "@/context/BusinessContext";
import { useSession } from "@/lib/auth-client";
import { isCurrentUserSuperAdmin } from "@/app/(admin)/(others-pages)/superadmin/actions";
import { AlertTriangle, Ban } from "lucide-react";

const MainContentArea = ({ children }: { children: React.ReactNode }) => {
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();
  const router = useRouter();
  const pathname = usePathname() || "/";
  const business = useBusiness();
  const { data: session } = useSession();
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  useEffect(() => {
    isCurrentUserSuperAdmin().then(setIsSuperAdmin).catch(() => {});
  }, []);

  const role =
    (session?.session as { role?: string } | undefined)?.role || "EMPLOYEE";

  const [nowYmd, setNowYmd] = useState("");
  useEffect(() => {
    setNowYmd(new Date().toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" }));
  }, []);

  // Evaluación de vencimiento de prueba / mensualidad (no aplica a LIFETIME ni SuperAdmin)
  const subStatus = (business as any)?.subscriptionStatus as string | undefined;
  const dueIso =
    subStatus === "TRIAL"
      ? (business as any)?.trialEndsAt
      : (business as any)?.paidUntil;
  let daysLeft: number | null = null;
  let dueLabel = "";
  if (nowYmd && dueIso && subStatus && subStatus !== "LIFETIME") {
    const d = new Date(dueIso);
    if (!isNaN(d.getTime())) {
      const dueYmd = d.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
      const [ny, nm, nd] = nowYmd.split("-").map(Number);
      const [dy, dm, dd] = dueYmd.split("-").map(Number);
      daysLeft = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(ny, nm - 1, nd)) / 86400000);
      dueLabel = dueYmd;
    }
  }

  const isSuspendedBlocked =
    subStatus === "SUSPENDED" && !isSuperAdmin && !pathname.startsWith("/superadmin");

  const showBillingBanner =
    role === "ADMIN" &&
    !isSuspendedBlocked &&
    subStatus &&
    subStatus !== "LIFETIME" &&
    (subStatus === "PAST_DUE" || (daysLeft !== null && daysLeft <= 5));

  const mainContentMargin = isMobileOpen
    ? "ml-0"
    : isExpanded || isHovered
    ? "lg:ml-[290px]"
    : "lg:ml-[90px]";

  const [isMobile, setIsMobile] = useState(false);
  const [hasOpenModal, setHasOpenModal] = useState(false);

  useEffect(() => {
    const checkIsMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };

    checkIsMobile();
    window.addEventListener("resize", checkIsMobile);
    return () => window.removeEventListener("resize", checkIsMobile);
  }, []);

  // Desactiva PullToRefresh mientras haya un modal o sheet abierto
  useEffect(() => {
    const checkDialogs = () => {
      setHasOpenModal(Boolean(document.querySelector('[role="dialog"]')));
    };
    checkDialogs();
    const observer = new MutationObserver(checkDialogs);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const handleRefresh = async () => {
    router.refresh();
    window.dispatchEvent(new Event("app:pullToRefresh"));
    return new Promise<void>((resolve) => setTimeout(resolve, 800));
  };

  const content = isSuspendedBlocked ? (
    <div className="p-6 mx-auto max-w-lg min-h-[calc(100svh-80px)] flex items-center justify-center">
      <div className="rounded-3xl border border-red-200 bg-white p-8 text-center shadow-sm dark:border-red-900/50 dark:bg-gray-900">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400">
          <Ban size={28} />
        </div>
        <h2 className="text-lg font-extrabold text-gray-900 dark:text-white">
          Suscripción temporalmente pausada
        </h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          El acceso de <strong>{business?.name || "este salón"}</strong> está pausado por renovación pendiente. Escríbenos por WhatsApp para reactivarlo en minutos.
        </p>
      </div>
    </div>
  ) : (
    <div className="p-4 pb-24 mx-auto max-w-(--breakpoint-2xl) md:p-6 lg:pb-6 min-h-[calc(100svh-56px)]">
      {showBillingBanner && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle size={17} className="shrink-0 text-amber-600" />
            <span>
              {subStatus === "TRIAL"
                ? daysLeft !== null && daysLeft < 0
                  ? `Tu periodo de prueba venció el ${dueLabel}.`
                  : `Tu mes de prueba termina en ${daysLeft ?? 0} ${daysLeft === 1 ? "día" : "días"} (${dueLabel}).`
                : daysLeft !== null && daysLeft < 0
                ? `Tu mensualidad venció el ${dueLabel}.`
                : `Tu mensualidad vence pronto (${dueLabel || "pendiente de renovación"}).`}
            </span>
          </div>
          <span className="font-bold text-amber-800 dark:text-amber-300">
            Contacta a soporte GlamOS para renovar
          </span>
        </div>
      )}
      {children}
    </div>
  );

  return (
    <>
      <div className={`flex-1 min-w-0 transition-all duration-300 ease-in-out ${mainContentMargin}`}>
        <AppHeader />
        <div>
          <PullToRefresh
            onRefresh={handleRefresh}
            isPullable={isMobile && !isMobileOpen && !hasOpenModal}
            className="ptr-safe"
          >
            {content}
          </PullToRefresh>
        </div>
      </div>
      <MobileBottomNav />
      {!isSuspendedBlocked && <HelpAssistantWidget />}
      {/* Backdrop y Sidebar al final del DOM y con z-[9990]/z-[9995] para cubrir
          siempre la barra superior, la barra inferior y cualquier sticky en móvil */}
      <Backdrop />
      <AppSidebar />
    </>
  );
};

export default MainContentArea;
