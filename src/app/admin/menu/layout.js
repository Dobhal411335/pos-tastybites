"use client";

import React, { useState } from "react";
import TopNavbar from "@/components/layout/TopNavbar";
import ModuleSidebar from "@/components/layout/ModuleSidebar";
import { FooterBar } from "@/components/layout/FooterBar";

export default function MenuModuleLayout({ children }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const sidebarGroups = [
    {
      title: "Create Menu",
      bgColorClass: "bg-blue-800",
      items: [
        { label: "Menu Category", href: "/admin/menu/categories" },
        { label: "Create Product", href: "/admin/menu/products" },
        { label: "Update Product Price", href: "/admin/menu/update-price" },
        { label: "Short & Direct Product", href: "/admin/menu/short_direct_products" },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col antialiased text-foreground font-sans">

      {/* Shared top navbar */}
      <TopNavbar
        onMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      />

      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Module Sidebar (Desktop) */}
        <div className="hidden md:block">
          <ModuleSidebar groups={sidebarGroups} />
        </div>

        {/* Left Module Sidebar (Mobile Drawer) */}
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/50 transition-opacity"
              onClick={() => setIsMobileMenuOpen(false)}
            ></div>
            <div className="relative flex w-64 max-w-xs flex-col bg-zinc-900 animate-slide-in-left">
              <ModuleSidebar groups={sidebarGroups} />
            </div>
          </div>
        )}

        {/* Right Content Viewport */}
        <main className="flex-1 overflow-y-auto p-8">
          <div className="mx-auto max-w-6xl bg-surface border border-[#ECECEC] p-6 sm:p-10 rounded-xl shadow-xs min-h-125">
            {children}
          </div>
        </main>
      </div>

      <FooterBar />
    </div>
  );
}
