"use client";
import { useState, useEffect } from "react";
import AppSidebar from "@/layout/AppSidebar";
import Backdrop from "@/layout/Backdrop";
import { useSidebar } from "@/context/SidebarContext";
import AppHeader from "@/layout/AppHeader";
import MobileBottomNav from "@/layout/MobileBottomNav";
import PullToRefresh from "react-simple-pull-to-refresh";
import { useRouter } from "next/navigation";

const MainContentArea = ({ children }: { children: React.ReactNode }) => {
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();
  const router = useRouter();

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

  const content = (
    <div className="p-4 pb-24 mx-auto max-w-(--breakpoint-2xl) md:p-6 lg:pb-6 min-h-[calc(100svh-56px)]">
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
      {/* Backdrop y Sidebar al final del DOM y con z-[9990]/z-[9995] para cubrir
          siempre la barra superior, la barra inferior y cualquier sticky en móvil */}
      <Backdrop />
      <AppSidebar />
    </>
  );
};

export default MainContentArea;
