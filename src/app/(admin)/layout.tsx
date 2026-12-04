import React from "react";
import { redirect } from "next/navigation";
import MainContentArea from "@/layout/MainContentArea";
import { requireSession } from "@/lib/session";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  try {
    await requireSession();
  } catch {
    redirect("/signin");
  }

  return (
    <div className="min-h-screen lg:flex">
      <MainContentArea>{children}</MainContentArea>
    </div>
  );
}
