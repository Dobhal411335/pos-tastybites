"use client";

import { FolderKanban } from "lucide-react";
import OrderManagementSection from "@/components/reports/admin/OrderManagementSection";

export default function AdminOrderManagementPage() {
  return (
    <div className="flex flex-col gap-8 min-w-0">
      <div className="min-w-0">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 shrink-0 rounded-lg bg-primary-soft text-primary flex items-center justify-center">
            <FolderKanban className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <h1 className="text-[28px] sm:text-[32px] leading-9 sm:leading-10 font-bold text-foreground m-0 tracking-tight">
            Order Management
          </h1>
        </div>
      </div>
      <OrderManagementSection />
    </div>
  );
}
