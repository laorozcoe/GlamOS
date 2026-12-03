'use client';
import { usePrinterContext } from '@/context/PrinterContext';

/**
 * Hook de impresora térmica WebUSB respaldado por un único PrinterProvider
 * global, evitando que Header, Agenda y Ventas se peleen por claimInterface(0).
 */
export const usePrinter = () => {
  return usePrinterContext();
};
