"use client";
import React, { useState } from "react";
import TopNavbar from "@/components/layout/TopNavbar";
import ModuleSidebar from "@/components/layout/ModuleSidebar";
import { FooterBar } from "@/components/layout/FooterBar";

export default function StockModuleLayout({ children }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const sidebarGroups = [
    {
      title: "Stock Management",
      color: "bg-[#12A594]",
      items: [
        { label: "Stock Main Category", href: "/admin/stock/category" },
        { label: "Create Product", href: "/admin/stock/products" },
        { label: "Stock In", href: "/admin/stock/in" },
        { label: "Stock Out", href: "/admin/stock/out" },
        { label: "Current Stock Level", href: "/admin/stock/level" },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col antialiased text-foreground font-sans">

      <TopNavbar
        onMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      />

      <div className="flex-1 flex overflow-hidden relative">
        <div className="hidden md:block">
          <ModuleSidebar groups={sidebarGroups} />
        </div>

        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsMobileMenuOpen(false)}></div>
            <div className="relative flex w-64 max-w-xs flex-col bg-zinc-900">
              <ModuleSidebar groups={sidebarGroups} />
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-6xl bg-surface border border-border p-6 rounded-xl shadow-xs min-h-125">
            {children}
          </div>
        </main>
      </div>
      <FooterBar />

    </div>
  );
}
