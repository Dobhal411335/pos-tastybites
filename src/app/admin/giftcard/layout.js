"use client";

import React, { useState } from "react";
import { usePathname } from "next/navigation";
import TopNavbar from "@/components/layout/TopNavbar";
import ModuleSidebar from "@/components/layout/ModuleSidebar";
import { FooterBar } from "@/components/layout/FooterBar";

export default function TablesModuleLayout({ children }) {
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  
  // Check if we are on the gift card print page
  const isPrintPage = pathname?.includes("/print/");

  const sidebarGroups = [
    {
      title: "Gift Card",
      color: "bg-[#1e40af]",
      items: [
        { label: "Create Gift Card", href: "/admin/giftcard/create" },
        { label: "Issue Gift Card", href: "/admin/giftcard/issue" },
        { label: "Gift Card Details", href: "/admin/giftcard/details" },
      ],
    },
  ];

  return (
    <div className={`${isPrintPage ? "h-screen overflow-hidden" : "min-h-screen"} bg-background flex flex-col antialiased text-foreground font-sans`}>

      {!isPrintPage && (
        <TopNavbar
          onMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        />
      )}

      <div className="flex-1 flex overflow-hidden relative">
        {!isPrintPage && (
          <div className="hidden md:block">
            <ModuleSidebar groups={sidebarGroups} />
          </div>
        )}

        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsMobileMenuOpen(false)}></div>
            <div className="relative flex w-64 max-w-xs flex-col bg-zinc-900">
              <ModuleSidebar groups={sidebarGroups} />
            </div>
          </div>
        )}

        {isPrintPage ? (
          <main className="flex-1 flex flex-col min-w-0 overflow-y-auto bg-gray-200">
            {children}
          </main>
        ) : (
          <main className="flex-1 overflow-y-auto p-4">
            <div className="mx-auto max-w-6xl bg-surface border border-border p-6 rounded-xl shadow-xs">
              {children}
            </div>
          </main>
        )}
      </div>
      {!isPrintPage && (
        <FooterBar />
      )}
      
    </div>
  );
}