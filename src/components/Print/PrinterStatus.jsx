"use client";
import React, { useEffect, useState } from "react";
import { PrinterCheck, PrinterX, PanelTopOpen } from "lucide-react";

/**
 * Controles de impresora térmica WebUSB.
 * Se ocultan automáticamente en navegadores sin WebUSB (iOS Safari, Firefox, móviles)
 * para no ensuciar el header con iconos rojos inoperantes.
 */
export const PrinterStatus = ({ status, onConnect, openDrawer }) => {
  const [hasWebUsb, setHasWebUsb] = useState(false);

  useEffect(() => {
    setHasWebUsb(typeof navigator !== "undefined" && "usb" in navigator);
  }, []);

  if (!hasWebUsb) return null;

  const statusConfig = {
    online: { color: "text-green-500", icon: PrinterCheck, label: "Impresora conectada" },
    connecting: { color: "text-yellow-500", icon: PrinterX, pulse: true, label: "Conectando impresora..." },
    busy: { color: "text-orange-500", icon: PrinterX, label: "Impresora ocupada" },
    offline: { color: "text-gray-400 hover:text-gray-600 dark:text-gray-500", icon: PrinterX, label: "Conectar impresora USB" },
  };
  const config = statusConfig[status] || statusConfig.offline;
  const Icon = config.icon;

  return (
    <div className="hidden lg:flex items-center gap-1.5">
      <button
        type="button"
        onClick={onConnect}
        title={config.label}
        aria-label={config.label}
        className="relative flex items-center justify-center w-10 h-10 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
      >
        {config.pulse && (
          <span className="animate-ping absolute top-2 right-2 h-2 w-2 rounded-full bg-yellow-400 opacity-75" />
        )}
        <Icon size={20} className={config.color} />
      </button>

      {status === "online" && (
        <button
          type="button"
          onClick={openDrawer}
          title="Abrir cajón de dinero"
          aria-label="Abrir cajón de dinero"
          className="flex items-center justify-center w-10 h-10 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors text-gray-600 dark:text-gray-300"
        >
          <PanelTopOpen size={20} />
        </button>
      )}
    </div>
  );
};
