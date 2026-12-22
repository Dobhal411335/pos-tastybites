"use client";

import React, { useState } from "react";
import TopNavbar from "@/components/layout/TopNavbar";
import ModuleSidebar from "@/components/layout/ModuleSidebar";
import { FooterBar } from "@/components/layout/FooterBar";

export default function UsersModuleLayout({ children }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const sidebarGroups = [
    {
      title: "Employee Management",
      color: "bg-[#0F6B7A]",
      items: [
        { label: "All Employees", href: "/admin/employee/lists" },
        { label: "Create Employee", href: "/admin/employee/create" },
        { label: "Roles & Permissions", href: "/admin/employee/roles" },
      ],
    },
    {
      title: "Workforce",
      color: "bg-[#1E3A8A]",
      items: [
        { label: "Shifts & Scheduling", href: "/admin/employee/shifts" },
      ],
    }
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
          <div className="mx-auto max-w-7xl bg-surface border border-border p-6 rounded-xl shadow-xs min-h-125">
            {children}
          </div>
        </main>
      </div>
      <FooterBar />

    </div>
  );
}
