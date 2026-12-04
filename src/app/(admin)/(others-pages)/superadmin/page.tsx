import React from "react";
import { redirect } from "next/navigation";
import { checkIsSuperAdmin } from "@/lib/superadmin";
import SuperAdminClient from "./SuperAdminClient";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const { isSuperAdmin } = await checkIsSuperAdmin();
  if (!isSuperAdmin) {
    redirect("/");
  }
  return <SuperAdminClient />;
}
