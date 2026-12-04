import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import { Outfit } from 'next/font/google';
import './globals.css';
import "flatpickr/dist/flatpickr.css";
import { SidebarProvider } from '@/context/SidebarContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { PrinterProvider } from '@/context/PrinterContext';
import { getBusiness } from "@/lib/getBusiness";
import { getBusinessIconSrc } from "@/lib/businessLogo";
import BusinessProvider from "@/context/BusinessProvider";
import { toPublicBusiness } from "@/lib/publicBusiness";
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const business = await getBusiness();
  return {
    title: business?.name || "GlamOS",
    icons: {
      apple: [{ url: getBusinessIconSrc(business, "apple-touch-icon.png"), sizes: "180x180" }],
      icon: [
        { url: getBusinessIconSrc(business, "favicon-32x32.png"), sizes: "32x32", type: "image/png" },
        { url: getBusinessIconSrc(business, "favicon-16x16.png"), sizes: "16x16", type: "image/png" },
      ],
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: business?.name || "GlamOS",
    },
  };
}

const outfit = Outfit({
  subsets: ["latin"],
});

// Only allow safe CSS value characters to prevent injection
const SAFE_CSS_VALUE = /^[a-zA-Z0-9#(),.\s%/-]+$/;

function buildThemeVars(themeColors: unknown): Record<string, string> | undefined {
  if (!themeColors || typeof themeColors !== 'object' || Array.isArray(themeColors)) {
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(themeColors as Record<string, unknown>)) {
    if (key.startsWith('--') && typeof val === 'string' && SAFE_CSS_VALUE.test(val)) {
      result[key] = val;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const business = await getBusiness();
  const themeVars = buildThemeVars(business?.themeColors);

  // Sin esto, los tokens de MercadoPago del negocio viajan al cliente dentro
  // del payload RSC de todas las paginas, /signin incluida.
  const publicBusiness = toPublicBusiness(business);

  return (
    <html lang="es" style={themeVars as React.CSSProperties}>
      <body className={`${outfit.className} dark:bg-gray-900 overscroll-none`}>
        <BusinessProvider business={publicBusiness}>
          <ToastContainer
            position="top-center"
            autoClose={3000}
            limit={3}
            newestOnTop
            style={{ zIndex: 999999 }}
          />
          <ThemeProvider>
            <PrinterProvider>
              <SidebarProvider>
                {children}
              </SidebarProvider>
            </PrinterProvider>
          </ThemeProvider>
        </BusinessProvider>
      </body>
    </html>
  );
}
