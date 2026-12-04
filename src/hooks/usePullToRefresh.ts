"use client";

import { useEffect, useRef } from "react";

/**
 * Ejecuta `onRefresh` cada vez que el usuario hace pull-to-refresh en móvil
 * (evento global `app:pullToRefresh` emitido por MainContentArea).
 */
export function usePullToRefresh(onRefresh: () => void | Promise<unknown>) {
  const cbRef = useRef(onRefresh);
  cbRef.current = onRefresh;

  useEffect(() => {
    const handler = () => {
      void cbRef.current();
    };
    window.addEventListener("app:pullToRefresh", handler);
    return () => window.removeEventListener("app:pullToRefresh", handler);
  }, []);
}
