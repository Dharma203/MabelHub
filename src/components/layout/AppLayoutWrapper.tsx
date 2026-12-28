"use client";

import React, { useEffect, useState, Suspense } from "react";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/sidebar/sidebar";

export default function AppLayoutWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Halaman login utama "/" dieksklusi dari Sidebar
  if (pathname === "/") {
    return <>{children}</>;
  }

  // Prototype QMS memakai sidebar sendiri (src/app/qms).
  if (pathname === "/qms" || pathname.startsWith("/qms/")) {
    return <>{children}</>;
  }

  // Pilihan portal setelah login berdiri sendiri, tanpa sidebar.
  if (pathname === "/portal") {
    return <>{children}</>;
  }

  // MPMS juga memakai sidebar sendiri (src/app/mpms).
  if (pathname === "/mpms" || pathname.startsWith("/mpms/")) {
    return <>{children}</>;
  }

  return (
    <div className="h-[100dvh] bg-blue-50 overflow-hidden relative">
      <Suspense fallback={null}>
        <Sidebar />
      </Suspense>
      {/* Lebar rail sidebar QMS = 72px (≥821px); di bawahnya top bar 64px. */}
      <div className="w-full min-w-0 h-[100dvh] overflow-y-auto relative main-content-area max-[820px]:pt-16 min-[821px]:pl-[72px]">
        {children}
      </div>
    </div>
  );
}
