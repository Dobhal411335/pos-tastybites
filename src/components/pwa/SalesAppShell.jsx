"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import EmployeeSidebar from "@/components/employee/EmployeeSidebar";
import { Loader2, Menu } from "lucide-react";
import { SocketProvider } from "@/components/providers/SocketProvider";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { SalesNavProvider } from "@/components/providers/SalesNavContext";
import { employeeFetch } from "@/lib/employeeFetch";
import { useEmployeeSessionRefresh } from "@/hooks/useEmployeeSessionRefresh";
import NotificationSoundPrompt from "@/components/common/NotificationSoundPrompt";
import ElectronPrintAgent from "@/components/printing/ElectronPrintAgent";
import { Button } from "@/components/ui/button";

export default function SalesAppShell({ children }) {
  const pathname = usePathname();
  const isLoginPage = pathname === "/sales/login" || pathname === "/login";
  const isFloorPage =
    pathname === "/sales/floor" ||
    pathname === "/floor" ||
    pathname?.endsWith("/floor");
  const isTodayOrdersPage =
    pathname === "/sales/today" ||
    pathname === "/today" ||
    pathname?.endsWith("/today");
  const usesInPageNavButton =
    isFloorPage ||
    isTodayOrdersPage ||
    pathname?.startsWith("/sales/orders/") ||
    pathname?.startsWith("/orders/") ||
    pathname?.startsWith("/sales/payment/") ||
    pathname?.startsWith("/payment/") ||
    pathname === "/sales/print-jobs" ||
    pathname?.startsWith("/sales/print-jobs/") ||
    pathname === "/sales/upcoming-offers" ||
    pathname === "/sales/reservations";
  const lockViewport = isFloorPage || isTodayOrdersPage;
  const [employeeUser, setEmployeeUser] = useState(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(!isLoginPage);
  const openSalesNav = useCallback(() => setIsMobileMenuOpen(true), []);

  useEmployeeSessionRefresh({ enabled: !isLoginPage && !loading && Boolean(employeeUser) });

  useEffect(() => {
    if (isLoginPage) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    const verifyAuth = async () => {
      try {
        const res = await employeeFetch("/api/auth/me");
        if (!res.ok) throw new Error("Unauthorized");
        const data = await res.json();
        const user = data.data?.employee || data.data;
        if (cancelled) return;
        if (data.success && user) {
          setEmployeeUser(user);
        } else {
          throw new Error("Unauthorized");
        }
      } catch (err) {
        if (!cancelled) {
          window.location.assign("/sales/login");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    // Auth once for the sales shell; child pages should use AuthProvider (useAuth), not /me again.
    verifyAuth();

    return () => {
      cancelled = true;
    };
  }, [isLoginPage]);

  const restaurantId = useMemo(() => {
    const user = employeeUser?.employee || employeeUser;
    const raw = user?.restaurant;
    if (!raw) return null;
    if (typeof raw === "string") return raw;
    if (typeof raw === "object") {
      return String(raw._id || raw.id || "") || null;
    }
    return String(raw);
  }, [employeeUser]);

  const employeeId = useMemo(() => {
    const user = employeeUser?.employee || employeeUser;
    return user?._id || user?.id || null;
  }, [employeeUser]);

  const employee = employeeUser?.employee || employeeUser;
  const employeeName =
    employee?.firstName && employee?.lastName
      ? `${employee.firstName} ${employee.lastName}`
      : employee?.name || employee?.firstName || "";
  const employeeRole = employee?.role || "Server";

  if (isLoginPage) {
    return children;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
      </div>
    );
  }

  return (
    <SocketProvider employeeId={employeeId} restaurantId={restaurantId}>
      <AuthProvider user={employee}>
        <SalesNavProvider openSalesNav={openSalesNav}>
          <div className="h-dvh max-h-dvh overflow-hidden bg-[#FAFAFA] flex flex-col antialiased text-zinc-900 font-sans">
            {!usesInPageNavButton ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="fixed left-3 top-3 z-40 h-11 w-11 rounded-xl border-stone-200 bg-white/95 text-stone-800 shadow-md backdrop-blur hover:bg-stone-50"
                onClick={openSalesNav}
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </Button>
            ) : null}

            <EmployeeSidebar
              open={isMobileMenuOpen}
              onOpenChange={setIsMobileMenuOpen}
              employeeName={employeeName}
              employeeRole={employeeRole}
            />

            <div className="flex-1 flex overflow-hidden relative min-h-0">
              <main
                className={`flex-1 min-h-0 ${lockViewport ? "overflow-hidden" : "overflow-y-auto"}`}
              >
                <div className="mx-auto max-w-8xl h-full min-h-0">{children}</div>
              </main>
            </div>
            <NotificationSoundPrompt />
            <ElectronPrintAgent />
          </div>
        </SalesNavProvider>
      </AuthProvider>
    </SocketProvider>
  );
}
