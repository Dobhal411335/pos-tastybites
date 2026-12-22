"use client";

import { Menu } from "lucide-react";
import { useSalesNav } from "@/components/providers/SalesNavContext";
import { cn } from "@/lib/utils";

export default function SalesNavMenuButton({ className }) {
  const { openSalesNav } = useSalesNav();

  return (
    <button
      type="button"
      onClick={openSalesNav}
      className={cn(
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-black bg-surface text-zinc-800 shadow-sm hover:bg-surface-muted cursor-pointer",
        className
      )}
      aria-label="Open navigation menu"
      title="Open navigation menu"
    >
      <Menu className="h-4 w-4 cursor-pointer" />
    </button>
  );
}
