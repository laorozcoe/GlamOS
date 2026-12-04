import React from "react";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import PayrollTabs from "./PayrollTabs";
import { PayrollWeekProvider } from "./PayrollWeekContext";

export default function PayrollLayout({ children }: { children: React.ReactNode }) {
  return (
    <PayrollWeekProvider>
      <div>
        <PageBreadcrumb pageTitle="Nómina" />
        <div className="mt-4 flex flex-col gap-4 sm:mt-5 sm:gap-5">
          <PayrollTabs />
          {children}
        </div>
      </div>
    </PayrollWeekProvider>
  );
}
