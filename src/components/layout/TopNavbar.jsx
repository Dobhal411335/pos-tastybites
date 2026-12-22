"use client";

import React from "react";
import Link from "next/link";
import { LogOut, Menu, UserCircle, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import Image from "next/image";
import DateTimeDisplay from "@/components/common/DateTimeDisplay";
import { useAdmin } from "@/context/AdminContext";
import { Badge } from "@/components/ui/badge";
export default function TopNavbar({ onMenuToggle }) {
  const router = useRouter();
  const { adminUser, companyInfo } = useAdmin();

  const logoSrc = companyInfo?.mainLogo?.url || "/BannerImage.png";
  const adminName = adminUser?.name || "Admin";

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (res.ok) {
        toast.success("Logged out successfully.");
        router.replace("/admin/login");
      }
    } catch (err) {
      toast.error("Logout failed. Please try again.");
    }
  };

  return (
    <header className="print:hidden sticky top-0 z-40 h-16 border-b border-border bg-header-bg">
      <div className="grid h-full grid-cols-[280px_1fr_auto] items-center px-5">
        {/* LEFT */}
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={onMenuToggle}
          >
            <Menu className="h-5 w-5" />
          </Button>

          <Link href="/admin/dashboard" className="flex items-center gap-3">
            <Image
              src={logoSrc}
              alt="Logo"
              width={170}
              height={60}
              className="object-contain"
            />

            <span className="print:hidden rounded-md bg-primary-soft px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
              Admin
            </span>
          </Link>
        </div>

        {/* CENTER */}
        <div className="hidden lg:flex justify-center">
          <DateTimeDisplay />
        </div>

        {/* RIGHT */}
        <div className="flex items-center justify-end gap-3">
          <Link
            href="/admin/dashboard"
            className="group hidden xl:flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2 shadow-sm transition hover:border-primary/40 hover:bg-primary-soft"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-soft group-hover:bg-primary">
              <LayoutDashboard className="h-5 w-5 text-primary group-hover:text-primary-foreground" />
            </div>

            <div className="leading-tight">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                Navigation
              </p>

              <p className="text-sm font-semibold text-foreground">
                Back to Dashboard
              </p>
            </div>
          </Link>

          <div className="hidden lg:flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft">
              <UserCircle className="h-5 w-5 text-primary" />
            </div>

            <div className="leading-tight">
              <p className="text-xs text-muted-foreground">Administrator</p>

              <p className="text-sm font-semibold text-foreground">
                {adminUser?.name || "System Admin"}
              </p>
            </div>

            <Badge className="bg-success-soft text-success hover:bg-success-soft">
              Online
            </Badge>
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={handleLogout}
            className="lg:hidden text-destructive"
          >
            <LogOut className="h-5 w-5" />
          </Button>

          <Button
            variant="destructive"
            onClick={handleLogout}
            className="hidden lg:flex h-12 gap-2 rounded-xl px-5 bg-destructive text-destructive-foreground hover:bg-destructive-hover"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </Button>
        </div>
      </div>
    </header>
  );
}
