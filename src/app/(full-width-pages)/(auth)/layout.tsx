import GridShape from "@/components/common/GridShape";
import ThemeTogglerTwo from "@/components/common/ThemeTogglerTwo";
import Link from "next/link";
import React from "react";
import { getBusiness } from "@/lib/getBusiness";
import { getBusinessLogoSrc } from "@/lib/businessLogo";


export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const business = await getBusiness();

  return (
    <div className="relative min-h-svh p-5 bg-white z-1 dark:bg-gray-900 sm:p-0">
      <div className="relative flex lg:flex-row w-full min-h-svh justify-center flex-col dark:bg-gray-900 sm:p-0">
        {children}
        <div className="lg:w-1/2 w-full min-h-svh bg-brand-950 dark:bg-white/5 lg:grid items-center hidden">
          <div className="relative items-center justify-center flex z-1">
            <GridShape />
            <div className="flex flex-col items-center max-w-xs">
              <Link href="/" className="block mb-4">
                <img
                  src={getBusinessLogoSrc(business, "login")}
                  alt={business?.name || "Logo"}
                  className="h-56 w-56 object-contain"
                />
              </Link>
              <p className="text-center text-gray-400 dark:text-white/60">
                {business?.name}
              </p>
            </div>
          </div>
        </div>
        <div className="fixed bottom-6 right-6 z-50 hidden sm:block">
          <ThemeTogglerTwo />
        </div>
      </div>
    </div>
  );
}
