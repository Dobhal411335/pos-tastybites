"use client";

import React, { useState } from "react";
import TopNavbar from "@/components/layout/TopNavbar";
import ModuleSidebar from "@/components/layout/ModuleSidebar";
import { FooterBar } from "@/components/layout/FooterBar";

const SIDEBAR_GROUPS = [
  {
    title: "Reports",
    color: "bg-primary",
    items: [
      { label: "Guest Directory", href: "/admin/reports/guests" },
      { label: "Employee & Staff", href: "/admin/reports/employees" },
      { label: "Admin Reports", href: "/admin/reports/admin", exact: true },
    ],
  },
  {
    title: "Financial & Accounting",
    color: "bg-emerald-500",
    items: [
      { label: "Overview", href: "/admin/reports/financial", exact: true },
      { label: "Day Closing", href: "/admin/reports/financial/day-closing" },
      { label: "Orders", href: "/admin/reports/financial/orders" },
      { label: "Payments", href: "/admin/reports/financial/payments" },
      { label: "Tax Summary", href: "/admin/reports/financial/tax" },
      { label: "Tips & Charges", href: "/admin/reports/financial/tips" },
      { label: "Discounts", href: "/admin/reports/financial/discounts" },
      { label: "Invoices", href: "/admin/reports/financial/invoices" },
    ],
  },
  {
    title: "Inventory & Stock",
    color: "bg-secondary",
    items: [
      { label: "Inventory & Stock Reports", href: "/admin/reports/inventory" },
    ],
  },
];

export default function ReportsModuleLayout({ children }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background flex flex-col antialiased text-foreground font-sans">
      <TopNavbar onMenuToggle={() => setIsMobileMenuOpen(!isMobileMenuOpen)} />

      <div className="flex-1 flex overflow-hidden relative">
        <div className="hidden md:block">
          <ModuleSidebar groups={SIDEBAR_GROUPS} />
        </div>

        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setIsMobileMenuOpen(false)}
            />
            <div className="relative flex w-64 max-w-xs flex-col bg-zinc-900">
              <ModuleSidebar groups={SIDEBAR_GROUPS} />
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

      <FooterBar />
    </div>
  );
}
