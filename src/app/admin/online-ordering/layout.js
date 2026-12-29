"use client";

import React, { useState } from "react";
import TopNavbar from "@/components/layout/TopNavbar";
import ModuleSidebar from "@/components/layout/ModuleSidebar";
import { FooterBar } from "@/components/layout/FooterBar";
import { ShoppingBag } from "lucide-react";

export default function OnlineOrderingModuleLayout({ children }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const sidebarGroups = [
    {
      title: "Online Ordering",
      color: "bg-primary",
      items: [
        {
          label: "Online Ordering",
          href: "/admin/online-ordering",
          icon: ShoppingBag,
        },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col antialiased text-foreground font-sans">
      <TopNavbar onMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)} />

      <div className="flex-1 flex overflow-hidden relative">
        <div className="hidden md:block">
          <ModuleSidebar groups={sidebarGroups} />
        </div>

        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <div className="relative flex w-64 max-w-xs flex-col bg-zinc-900">
              <ModuleSidebar groups={sidebarGroups} />
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto bg-background p-6 sm:p-8 md:p-12">
          <div className="mx-auto max-w-5xl">{children}</div>
        </main>
      </div>
      <FooterBar />
    </div>
  );
}
