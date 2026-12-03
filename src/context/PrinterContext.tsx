"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import EscPosEncoder from "esc-pos-encoder";
import { useBusiness } from "@/context/BusinessContext";

type PrinterStatusType = "offline" | "connecting" | "online" | "busy";

interface PrinterContextValue {
  device: any;
  isPrinting: boolean;
  printerError: string;
  status: PrinterStatusType;
  connect: () => Promise<boolean | undefined>;
  printTicket: (ticketData: any) => Promise<boolean>;
  printAppointmentTicket: (datos: any) => Promise<boolean>;
  openDrawer: () => Promise<boolean>;
}

const PrinterContext = createContext<PrinterContextValue | null>(null);

function formatPaymentMethod(method?: string): string {
  switch (method) {
    case "CASH":
      return "EFECTIVO";
    case "CARD":
      return "TARJETA";
    case "TRANSFER":
      return "TRANSFERENCIA";
    case "MÚLTIPLE":
    case "MULTIPLE":
      return "MULTIPLE";
    default:
      return String(method || "PAGO").toUpperCase();
  }
}

export function PrinterProvider({ children }: { children: React.ReactNode }) {
  const business = useBusiness();
  const rutaLogoTicket = business?.slug ? `/${business.slug}/logo_ticket-bw.png` : null;

  const [device, setDevice] = useState<any>(null);
  const deviceRef = useRef<any>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printerError, setPrinterError] = useState("");
  const [status, setStatus] = useState<PrinterStatusType>("offline");

  const connectToDevice = async (usbDevice: any): Promise<boolean> => {
    if (!usbDevice) return false;
    if (deviceRef.current === usbDevice && usbDevice.opened) {
      setStatus("online");
      return true;
    }

    setStatus("connecting");
    try {
      if (!usbDevice.opened) {
        await usbDevice.open();
      }
      if (!usbDevice.configuration) {
        await usbDevice.selectConfiguration(1);
      }
      await usbDevice.claimInterface(0);
      deviceRef.current = usbDevice;
      setDevice(usbDevice);
      setStatus("online");
      return true;
    } catch (err: any) {
      if (err?.name === "SecurityError") {
        setPrinterError("Acceso denegado: Cambia el driver a WinUSB con Zadig.");
      } else if (err?.message?.includes("An operation that changes the device state")) {
        setStatus("busy");
      } else {
        setStatus("offline");
      }
      return false;
    }
  };

  const ensureConnectedDevice = async (): Promise<any | null> => {
    if (deviceRef.current && deviceRef.current.opened) {
      return deviceRef.current;
    }
    if (typeof navigator === "undefined" || !(navigator as any).usb) {
      return null;
    }
    const devices = await (navigator as any).usb.getDevices();
    for (const d of devices) {
      const ok = await connectToDevice(d);
      if (ok) return d;
    }
    return null;
  };

  // Auto-conexión única al montar (sin bucle [device]) + listener de desconexión USB
  useEffect(() => {
    if (typeof navigator === "undefined" || !(navigator as any).usb) return;

    let cancelled = false;
    (async () => {
      try {
        const devices = await (navigator as any).usb.getDevices();
        for (const usbDevice of devices) {
          if (cancelled) break;
          const ok = await connectToDevice(usbDevice);
          if (ok) break;
        }
      } catch {
        // silencioso
      }
    })();

    const handleDisconnect = (event: any) => {
      if (deviceRef.current && event?.device === deviceRef.current) {
        deviceRef.current = null;
        setDevice(null);
        setStatus("offline");
      }
    };

    const cleanup = async () => {
      const current = deviceRef.current;
      if (current && current.opened) {
        try {
          await current.releaseInterface(0);
          await current.close();
        } catch {
          // silencioso
        }
      }
    };

    (navigator as any).usb.addEventListener?.("disconnect", handleDisconnect);
    window.addEventListener("beforeunload", cleanup);

    return () => {
      cancelled = true;
      (navigator as any).usb.removeEventListener?.("disconnect", handleDisconnect);
      window.removeEventListener("beforeunload", cleanup);
      cleanup();
    };
  }, []);

  const requestPrinter = async () => {
    if (typeof navigator === "undefined" || !(navigator as any).usb) {
      setPrinterError("Este navegador no soporta impresoras USB (WebUSB).");
      return false;
    }
    try {
      const selectedDevice = await (navigator as any).usb.requestDevice({ filters: [] });
      return await connectToDevice(selectedDevice);
    } catch {
      return false;
    }
  };

  const processImageOnCanvas = (url: string): Promise<HTMLCanvasElement | null> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "Anonymous";
      img.src = url;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const targetWidth = 304;
        const aspectRatio = img.height / img.width;
        canvas.width = targetWidth;
        canvas.height = Math.floor(targetWidth * aspectRatio);
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas);
      };
      img.onerror = () => resolve(null);
    });
  };

  const generateLine = (qty: number, desc: string, price: number) => {
    const qtyStr = `${qty}x`;
    const priceStr = `$${Number(price).toFixed(2)}`;
    const cleanDesc = (desc || "Item").substring(0, 15).trim();
    const leftPart = `${qtyStr} ${cleanDesc}`;
    const spaceCount = 32 - leftPart.length - priceStr.length;
    const spaces = " ".repeat(Math.max(0, spaceCount));
    return `${leftPart}${spaces}${priceStr}\n`;
  };

  const generateDateLine = (date: string, time: string, folio: string | number) => {
    const dateStr = `${date} ${time}`;
    const spaceCount = 32 - dateStr.length - folio.toString().length;
    const spaces = " ".repeat(Math.max(0, spaceCount));
    return `${dateStr}${spaces}${folio}\n`;
  };

  const sendToUsb = async (currentDevice: any, encoded: Uint8Array) => {
    const interfaceData = currentDevice.configuration?.interfaces?.[0];
    const endpoint = interfaceData?.alternates?.[0]?.endpoints?.find(
      (e: any) => e.direction === "out"
    );
    if (!endpoint) {
      throw new Error("Endpoint de escritura USB no encontrado");
    }
    await currentDevice.transferOut(endpoint.endpointNumber, encoded);
  };

  const printTicket = async (ticketData: any): Promise<boolean> => {
    setIsPrinting(true);
    setPrinterError("");

    try {
      const currentDevice = await ensureConnectedDevice();
      if (!currentDevice) {
        setStatus("offline");
        setPrinterError("Sin impresora conectada");
        return false;
      }

      const imgCanvas = rutaLogoTicket ? await processImageOnCanvas(rutaLogoTicket) : null;
      const encoder = new EscPosEncoder({
        width: 32,
        imageMode: "raster",
        codepageMapping: "xprinter",
      });

      let printJob = encoder.initialize().codepage("cp850").raw([0x1b, 0x33, 20]);

      if (imgCanvas) {
        printJob = printJob
          .align("center")
          .image(imgCanvas, imgCanvas.width, imgCanvas.height, "atkinson");
      }

      printJob = printJob
        .newline()
        .bold(true)
        .text(`${ticketData.businessName}\n`)
        .bold(false)
        .text(generateDateLine(ticketData.date, ticketData.time, ticketData.folio))
        .text("--------------------------------\n");

      (ticketData.items || []).forEach((item: any) => {
        printJob = printJob.text(
          generateLine(item.quantity, item.ticket_desc || item.name, item.price)
        );
      });

      printJob = printJob.text("--------------------------------\n").align("right");

      if (ticketData.discount > 0) {
        const subStr = `SUBTOTAL: $${Number(ticketData.originalTotal).toFixed(2)}\n`;
        const couponStr = ticketData.couponCode ? `CUPON: ${ticketData.couponCode}\n` : "";
        const discStr = `DESCUENTO: -$${Number(ticketData.discount).toFixed(2)}\n`;
        printJob = printJob.text(subStr);
        if (couponStr) printJob = printJob.text(couponStr);
        printJob = printJob.text(discStr);
      }

      printJob = printJob
        .bold(true)
        .text(`TOTAL: $${Number(ticketData.total).toFixed(2)}\n`)
        .bold(false);

      const metodoTxt = formatPaymentMethod(ticketData.paymentMethod);
      printJob = printJob.text(`PAGO: ${metodoTxt}\n`);

      if (ticketData.paymentMethod === "CASH") {
        printJob = printJob
          .text(`RECIBIDO: $${Number(ticketData.received).toFixed(2)}\n`)
          .text(`CAMBIO: $${Number(ticketData.change).toFixed(2)}\n`);
      }

      printJob = printJob
        .newline()
        .align("center")
        .text(
          business?.slug === "brillartebloom"
            ? "Gracias por confiar en mis manos\n  para hacer brillar las tuyas  \n"
            : "¡Gracias por su compra!\n"
        )
        .newline()
        .newline()
        .newline()
        .cut();

      // Abrir cajón únicamente cuando hubo efectivo involucrado (no en tarjeta/transferencia).
      if (
        ticketData.paymentMethod === "CASH" ||
        ticketData.paymentMethod === "MÚLTIPLE" ||
        ticketData.paymentMethod === "MULTIPLE"
      ) {
        printJob = printJob.pulse();
      }

      await sendToUsb(currentDevice, printJob.encode());
      return true;
    } catch (err: any) {
      console.error("Error en printTicket:", err);
      setPrinterError(err?.message || "Error imprimiendo ticket");
      return false;
    } finally {
      setIsPrinting(false);
    }
  };

  const printAppointmentTicket = async (datos: any): Promise<boolean> => {
    setIsPrinting(true);
    setPrinterError("");

    try {
      const currentDevice = await ensureConnectedDevice();
      if (!currentDevice) {
        setStatus("offline");
        setPrinterError("Sin impresora conectada");
        return false;
      }

      const imgCanvas = rutaLogoTicket ? await processImageOnCanvas(rutaLogoTicket) : null;
      const encoder = new EscPosEncoder({
        width: 32,
        imageMode: "raster",
        codepageMapping: "xprinter",
      });

      let printJob = encoder.initialize().codepage("cp850").raw([0x1b, 0x33, 20]);
      if (imgCanvas) {
        printJob = printJob
          .align("center")
          .image(imgCanvas, imgCanvas.width, imgCanvas.height, "atkinson");
      }

      printJob = printJob
        .newline()
        .align("center")
        .bold(true)
        .text(`${datos.businessName}\n`)
        .text("COMPROBANTE DE CITA\n")
        .bold(false)
        .text("--------------------------------\n")
        .align("left")
        .text(`FOLIO: ${datos.folio}\n`)
        .text(`FECHA: ${datos.fecha}\n`)
        .text(`HORA:  ${datos.hora} a ${datos.horaFin}\n`)
        .text(`ATIENDE: ${(datos.especialista || "").substring(0, 23)}\n`)
        .text(`CLIENTE: ${(datos.cliente || "").substring(0, 23)}\n`)
        .text("--------------------------------\n");

      (datos.servicios || []).forEach((s: any) => {
        printJob = printJob.text(generateLine(1, s.descripcion, s.precio));
      });

      printJob = printJob
        .text("--------------------------------\n")
        .align("right")
        .text(`TOTAL: $${Number(datos.total).toFixed(2)}\n`)
        .bold(true)
        .text(`ANTICIPO: $${Number(datos.anticipado).toFixed(2)}\n`)
        .bold(false)
        .text(`SALDO: $${Number(datos.saldo).toFixed(2)}\n`)
        .align("left")
        .text(`PAGO: ${formatPaymentMethod(datos.metodo)}\n`)
        .newline()
        .align("center")
        .text("Este comprobante no es un\n")
        .text("    ticket de venta.     \n")
        .newline()
        .newline()
        .newline()
        .cut();

      if (datos.metodo === "CASH") {
        printJob = printJob.pulse();
      }

      await sendToUsb(currentDevice, printJob.encode());
      return true;
    } catch (err: any) {
      console.error("Error imprimiendo comprobante de cita:", err);
      setPrinterError(err?.message || "Error imprimiendo comprobante");
      return false;
    } finally {
      setIsPrinting(false);
    }
  };

  const openDrawer = async (): Promise<boolean> => {
    setIsPrinting(true);
    setPrinterError("");
    try {
      const currentDevice = await ensureConnectedDevice();
      if (!currentDevice) {
        throw new Error("Impresora desconectada. Conéctala primero.");
      }

      const encoder = new EscPosEncoder();
      const result = encoder.initialize().pulse().encode();
      await sendToUsb(currentDevice, result);
      return true;
    } catch (err: any) {
      console.error("Error al abrir caja:", err);
      setPrinterError("Error al abrir caja: " + (err?.message || ""));
      return false;
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <PrinterContext.Provider
      value={{
        device,
        isPrinting,
        printerError,
        status,
        connect: requestPrinter,
        printTicket,
        printAppointmentTicket,
        openDrawer,
      }}
    >
      {children}
    </PrinterContext.Provider>
  );
}

export function usePrinterContext(): PrinterContextValue {
  const ctx = useContext(PrinterContext);
  if (!ctx) {
    return {
      device: null,
      isPrinting: false,
      printerError: "",
      status: "offline",
      connect: async () => false,
      printTicket: async () => false,
      printAppointmentTicket: async () => false,
      openDrawer: async () => false,
    };
  }
  return ctx;
}
