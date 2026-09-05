import React from "react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DineroTabs from "./DineroTabs";

export default function DineroLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <PageBreadcrumb pageTitle="Dinero" />
      <div className="mt-5 flex flex-col gap-5 sm:mt-6 sm:gap-6">
        <DineroTabs />
        {children}
      </div>
    </div>
  );
}
