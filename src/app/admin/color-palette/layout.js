"use client";

import React, { useState } from "react";
import TopNavbar from "@/components/layout/TopNavbar";
import ModuleSidebar from "@/components/layout/ModuleSidebar";
import { FooterBar } from "@/components/layout/FooterBar";

export default function ColorPaletteLayout({ children }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const sidebarGroups = [
    {
      title: "Appearance",
      color: "bg-primary",
      items: [
        { label: "Color Palette", href: "/admin/color-palette", exact: true },
        { label: "Company Settings", href: "/admin/settings", exact: true },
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
            <div className="relative flex w-64 max-w-xs flex-col bg-sidebar-bg">
              <ModuleSidebar groups={sidebarGroups} />
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto bg-background p-6 sm:p-8 md:p-10">
          <div className="mx-auto max-w-360">{children}</div>
        </main>
      </div>
      <FooterBar />
    </div>
  );
}
