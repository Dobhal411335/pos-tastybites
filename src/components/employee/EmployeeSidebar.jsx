"use client";

import React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Grid2X2,
  ShoppingBag,
  CalendarDays,
  Gift,
  FileBarChart2,
  Printer,
  BellRing,
  Settings2,
  Home,
  LogOut,
  Loader2,
  AlertTriangle,
  UserCheck,
  Palette,
  CreditCard,
} from "lucide-react";
import { toast } from "sonner";
import {
  canManageColorPalette,
  canAccessGiftCards,
  canManageOnlineOrdering,
} from "@/utils/floorRoles";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import DateTimeDisplay from "@/components/common/DateTimeDisplay";
import { employeeFetch } from "@/lib/employeeFetch";
import { useSocket } from "@/components/providers/SocketProvider";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const NAV_SECTIONS = [
  {
    title: "Operations",
    tone: {
      shell: "border-border bg-surface-muted/70",
      label: "text-foreground",
      dot: "bg-foreground",
      iconIdle: "bg-surface text-foreground border border-border",
      itemHover: "hover:bg-surface hover:text-foreground",
      active: "border border-primary-border bg-primary text-primary-foreground shadow-sm",
    },
    items: [
      { label: "Floor", href: "/floor", icon: Grid2X2 },
      {
        label: "Orders",
        href: "/sales/today",
        icon: ShoppingBag,
        showUnpaidBadge: true,
      },
      {
        label: "Table Bookings",
        href: "/sales/reservations",
        icon: CalendarDays,
        showBookingBadge: true,
      },
      {
        label: "Upcoming Offers",
        href: "/sales/upcoming-offers",
        icon: Gift,
        showUpcomingOffersBadge: true,
      },
    ],
  },
  {
    title: "Reports",
    tone: {
      shell: "border-border bg-surface-muted/70",
      label: "text-foreground",
      dot: "bg-foreground",
      iconIdle: "bg-surface text-foreground border border-border",
      itemHover: "hover:bg-surface hover:text-foreground",
      active: "border border-primary-border bg-primary text-primary-foreground shadow-sm",
    },
    items: [
      {
        label: "EOD",
        href: "/sales/reports/end-of-day",
        icon: FileBarChart2,
      },
      {
        label: "Today Sales",
        href: "/sales/today-sales",
        icon: ShoppingBag,
      },
      {
        label: "Staff Performance",
        href: "/sales/staff-performance",
        icon: UserCheck,
      },
    ],
  },
  {
    title: "Tools",
    tone: {
      shell: "border-border bg-surface-muted/70",
      label: "text-foreground",
      dot: "bg-foreground",
      iconIdle: "bg-surface text-foreground border border-border",
      itemHover: "hover:bg-surface hover:text-foreground",
      active: "border border-success-border bg-success text-success-foreground shadow-sm",
    },
    items: [
      {
        label: "Print Jobs",
        href: "/sales/print-jobs",
        icon: Printer,
      },
      {
        label: "Printers",
        href: "/sales/printers",
        icon: Settings2,
      },
      {
        label: "Notifications",
        href: "/sales/notifications",
        icon: BellRing,
      },
      {
        label: "Create/Issue Giftcard",
        href: "/sales/giftcards",
        icon: CreditCard,
        requiresGiftCardAccess: true,
      },
      {
        label: "Color Palette",
        href: "/sales/color-palette",
        icon: Palette,
        requiresPaletteAccess: true,
      },
      {
        label: "Pause Online Ordering",
        href: "/sales/online-ordering",
        icon: ShoppingBag,
        requiresOnlineOrderingAccess: true,
      },
    ],
  },
];

function navActive(pathname, href) {
  if (href === "/floor") {
    return (
      pathname === "/floor" ||
      pathname === "/sales/floor" ||
      (pathname?.startsWith("/sales/orders") &&
        !pathname?.startsWith("/sales/orders/takeaway") &&
        !pathname?.startsWith("/sales/orders/staff"))
    );
  }
  if (href === "/sales/take-away") {
    return (
      pathname === "/sales/take-away" ||
      pathname?.startsWith("/sales/orders/takeaway")
    );
  }
  if (href === "/sales/staff") {
    return (
      pathname === "/sales/staff" ||
      pathname?.startsWith("/sales/orders/staff")
    );
  }
  return pathname === href || pathname?.startsWith(href + "/");
}

export default function EmployeeSidebar({
  open,
  onOpenChange,
  employeeName = "Employee",
  employeeRole = "Server",
}) {
  const pathname = usePathname();
  const [unpaidCount, setUnpaidCount] = React.useState(0);
  const [pendingBookings, setPendingBookings] = React.useState(0);
  const [upcomingOffersCount, setUpcomingOffersCount] = React.useState(0);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = React.useState(false);
  const [closeBlockedOpen, setCloseBlockedOpen] = React.useState(false);
  const [closeBlockers, setCloseBlockers] = React.useState(null);
  const [checkingClose, setCheckingClose] = React.useState(false);
  const [closingRestaurant, setClosingRestaurant] = React.useState(false);
  const { socket } = useSocket();

  const refreshUnpaidCount = React.useCallback(async () => {
    try {
      const res = await employeeFetch("/api/orders/employee?unpaidCount=true");
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success) {
        setUnpaidCount(Number(json.data?.unpaidCount) || 0);
      }
    } catch {
      // ignore badge errors
    }
  }, []);

  const refreshPendingBookings = React.useCallback(async () => {
    try {
      const res = await employeeFetch(
        "/api/sales/reservations?pendingCount=true"
      );
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success) {
        setPendingBookings(Number(json.data?.pendingCount) || 0);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshUpcomingOffers = React.useCallback(async () => {
    try {
      const res = await employeeFetch(
        "/api/sales/upcoming-offers?pendingCount=true"
      );
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success) {
        setUpcomingOffersCount(Number(json.data?.pendingCount) || 0);
      }
    } catch {
      // ignore
    }
  }, []);

  React.useEffect(() => {
    refreshUnpaidCount();
    refreshPendingBookings();
    refreshUpcomingOffers();
  }, [
    refreshUnpaidCount,
    refreshPendingBookings,
    refreshUpcomingOffers,
    pathname,
  ]);

  React.useEffect(() => {
    if (!socket) return undefined;
    const onOrderChange = () => {
      refreshUnpaidCount();
      refreshUpcomingOffers();
    };
    const onBookingChange = () => refreshPendingBookings();
    socket.on("order:created", onOrderChange);
    socket.on("order:updated", onOrderChange);
    socket.on("payment:completed", onOrderChange);
    socket.on("reservation:created", onBookingChange);
    socket.on("reservation:updated", onBookingChange);
    return () => {
      socket.off("order:created", onOrderChange);
      socket.off("order:updated", onOrderChange);
      socket.off("payment:completed", onOrderChange);
      socket.off("reservation:created", onBookingChange);
      socket.off("reservation:updated", onBookingChange);
    };
  }, [
    socket,
    refreshUnpaidCount,
    refreshPendingBookings,
    refreshUpcomingOffers,
  ]);

  const getBadgeCount = (item) => {
    if (item.showUnpaidBadge) return unpaidCount;
    if (item.showBookingBadge) return pendingBookings;
    if (item.showUpcomingOffersBadge) return upcomingOffersCount;
    return 0;
  };

  const showCloseBlockers = (blockers) => {
    setCloseBlockers(blockers || null);
    setConfirmCloseOpen(false);
    setCloseBlockedOpen(true);
  };

  const handleLogout = async () => {
    if (loggingOut || closingRestaurant) return;
    setLoggingOut(true);
    onOpenChange?.(false);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch("/api/employee/auth/logout", {
        method: "POST",
        credentials: "include",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        toast.success("Logged out successfully.");
      }
    } catch {
      toast.message("Signing out…");
    } finally {
      window.location.assign("/sales/login");
    }
  };

  const handleDayCloseClick = async () => {
    if (loggingOut || closingRestaurant || checkingClose) return;
    onOpenChange?.(false);
    setCheckingClose(true);
    try {
      const res = await employeeFetch("/api/employees/close-restaurant");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.message || "Could not verify restaurant status.");
        return;
      }
      const blockers = data.data;
      if (blockers && !blockers.canClose) {
        showCloseBlockers(blockers);
        return;
      }
      setCloseBlockers(null);
      setConfirmCloseOpen(true);
    } catch {
      toast.error("Could not verify restaurant status.");
    } finally {
      setCheckingClose(false);
    }
  };

  const handleCloseRestaurant = async () => {
    if (closingRestaurant || loggingOut || checkingClose) return;
    setConfirmCloseOpen(false);
    setClosingRestaurant(true);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await employeeFetch("/api/employees/close-restaurant", {
        method: "POST",
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        toast.success("Restaurant closed. All employees logged out.");
        window.location.assign("/sales/login");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 || data.code === "CLOSE_BLOCKED") {
        setClosingRestaurant(false);
        showCloseBlockers(data.data);
        toast.error(
          data.message || "Clear pending orders and booked tables first."
        );
        return;
      }
      toast.error(data.message || "Failed to close restaurant.");
      setClosingRestaurant(false);
    } catch {
      toast.error("Failed to close restaurant.");
      setClosingRestaurant(false);
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="left"
          className="flex w-[min(320px,100vw)] flex-col gap-0 border-r border-border bg-sidebar-bg p-0 sm:max-w-xs"
        >
          <SheetHeader className="space-y-3 border-b border-border bg-header-bg px-2 py-4 pr-12 text-left">
            <div className="flex min-w-0 items-center gap-2.5 px-2">
              <Link
                href="/floor"
                onClick={() => onOpenChange(false)}
                className="inline-flex shrink-0 items-center"
              >
                <Image
                  src="/BannerImage.png"
                  alt="Tasty Bites"
                  width={130}
                  height={44}
                  className="h-9 w-auto object-contain"
                  priority
                />
              </Link>
              <Badge
                variant="secondary"
                className="h-6 shrink-0 border border-border bg-surface-muted px-2 py-0.5 text-[10px] uppercase tracking-wider text-foreground hover:bg-surface-muted"
              >
                Sales POS
              </Badge>
            </div>
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SheetDescription className="sr-only">
              Floor, orders, reports, tools, day close, and logout
            </SheetDescription>
            <div className="w-full min-w-0 px-2">
              <DateTimeDisplay />
            </div>
          </SheetHeader>

          <div className="border-b border-border bg-surface-muted/60 px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="relative shrink-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-primary-border bg-primary text-sm font-bold text-primary-foreground">
                  {employeeName?.charAt(0)?.toUpperCase() || "E"}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-success" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-foreground">
                  {employeeName || "Employee"}
                </p>
                <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {employeeRole}
                </p>
              </div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 no-scrollbar">
            <div className="space-y-3">
              {NAV_SECTIONS.map((section) => (
                <div
                  key={section.title}
                  className={`rounded-2xl border p-2 ${section.tone.shell}`}
                >
                  <p
                    className={`mb-2 flex items-center gap-2 px-2 text-[11px] font-bold uppercase tracking-wider ${section.tone.label}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${section.tone.dot}`}
                    />
                    {section.title}
                  </p>
                  <div className="space-y-1">
                    {section.items
                      .filter((item) => {
                        if (item.requiresPaletteAccess && !canManageColorPalette(employeeRole)) {
                          return false;
                        }
                        if (item.requiresGiftCardAccess && !canAccessGiftCards(employeeRole)) {
                          return false;
                        }
                        if (
                          item.requiresOnlineOrderingAccess &&
                          !canManageOnlineOrdering(employeeRole)
                        ) {
                          return false;
                        }
                        return true;
                      })
                      .map((item) => {
                      const Icon = item.icon;
                      const active = navActive(pathname, item.href);
                      const badgeCount = getBadgeCount(item);

                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => onOpenChange?.(false)}
                          className={`flex min-h-11 items-center gap-3 rounded-xl px-2.5 text-sm font-semibold transition-colors ${
                            active
                              ? section.tone.active
                              : `border border-transparent text-foreground ${section.tone.itemHover}`
                          }`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              active
                                ? "bg-surface/20"
                                : section.tone.iconIdle
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="flex-1 truncate">{item.label}</span>
                          {badgeCount > 0 ? (
                            <span
                              className={`inline-flex min-w-5 items-center justify-center rounded-full border px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                                active
                                  ? "border-border bg-surface text-foreground"
                                  : "border-destructive-border bg-destructive text-destructive-foreground"
                              }`}
                            >
                              {badgeCount > 99 ? "99+" : badgeCount}
                            </span>
                          ) : null}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </nav>

          <div className="shrink-0 space-y-2 border-t border-border bg-surface p-3">
            <button
              type="button"
              disabled={loggingOut || closingRestaurant || checkingClose}
              onClick={handleDayCloseClick}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-warning/35 bg-warning-soft px-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted disabled:opacity-50"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-warning/30 bg-surface text-warning">
                {checkingClose ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Home className="h-4 w-4" />
                )}
              </span>
              <span>Day Close</span>
            </button>
            <button
              type="button"
              disabled={loggingOut || closingRestaurant}
              onClick={handleLogout}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-destructive/30 bg-destructive-soft px-2.5 text-sm font-semibold text-destructive transition-colors hover:bg-destructive hover:text-destructive-foreground disabled:opacity-50"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-destructive/25 bg-surface text-destructive">
                {loggingOut ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogOut className="h-4 w-4" />
                )}
              </span>
              <span>Logout</span>
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={closeBlockedOpen} onOpenChange={setCloseBlockedOpen}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Cannot close restaurant
            </AlertDialogTitle>
            <AlertDialogDescription>
              Settle every pending order and release every booked table before
              day close. Future-dated online offer bookings do not block close.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="max-h-[50vh] space-y-3 overflow-y-auto">
            {closeBlockers?.pendingOrderCount > 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                <p className="text-sm font-semibold text-amber-950">
                  {closeBlockers.pendingOrderCount} pending order
                  {closeBlockers.pendingOrderCount === 1 ? "" : "s"}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {(closeBlockers.pendingOrders || []).map((order) => (
                    <li
                      key={order.id}
                      className="text-[13px] text-amber-900"
                    >
                      #{order.orderNumber}
                      {order.tableNo ? ` · ${order.tableNo}` : ""}
                      {order.status ? ` · ${order.status}` : ""}
                    </li>
                  ))}
                </ul>
                {closeBlockers.pendingOrderCount >
                (closeBlockers.pendingOrders || []).length ? (
                  <p className="mt-1.5 text-xs text-amber-800">
                    +
                    {closeBlockers.pendingOrderCount -
                      closeBlockers.pendingOrders.length}{" "}
                    more on the Orders page
                  </p>
                ) : null}
              </div>
            ) : null}

            {closeBlockers?.bookedTableCount > 0 ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                <p className="text-sm font-semibold text-rose-950">
                  {closeBlockers.bookedTableCount} booked table
                  {closeBlockers.bookedTableCount === 1 ? "" : "s"}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {(closeBlockers.bookedTables || []).map((table) => (
                    <li
                      key={table.sessionId}
                      className="text-[13px] text-rose-900"
                    >
                      Table {table.tableNumber}
                      {table.employeeName
                        ? ` · ${table.employeeName}`
                        : ""}
                      {table.guestCount
                        ? ` · ${table.guestCount} guests`
                        : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <AlertDialogFooter className="flex-col sm:flex-row sm:justify-end gap-2">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            {closeBlockers?.pendingOrderCount > 0 ? (
              <Button asChild variant="outline">
                <Link
                  href="/sales/today"
                  onClick={() => setCloseBlockedOpen(false)}
                >
                  Go to Orders
                </Link>
              </Button>
            ) : null}
            {closeBlockers?.bookedTableCount > 0 ? (
              <Button
                asChild
                className="border border-primary-border bg-primary hover:bg-primary-hover text-primary-foreground"
              >
                <Link
                  href="/floor"
                  onClick={() => setCloseBlockedOpen(false)}
                >
                  Go to Floor
                </Link>
              </Button>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmCloseOpen} onOpenChange={setConfirmCloseOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close restaurant?</AlertDialogTitle>
            <AlertDialogDescription>
              All pending orders are settled and all tables are free. Close the
              restaurant and log out all employees? Staff can clock back in later
              from the same registered device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closingRestaurant}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleCloseRestaurant();
              }}
              disabled={closingRestaurant}
              className="border border-destructive-border bg-destructive hover:bg-destructive-hover text-destructive-foreground"
            >
              Close Restaurant
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {typeof document !== "undefined" &&
        (checkingClose || closingRestaurant) &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-[2px]">
            <div className="flex flex-col items-center gap-4 rounded-2xl bg-zinc-950/80 px-10 py-8 shadow-2xl ring-1 ring-white/10">
              <Loader2 className="h-10 w-10 animate-spin text-orange-400" />
              <div className="text-center">
                <p className="text-base font-bold text-white">
                  {closingRestaurant
                    ? "Closing restaurant"
                    : "Checking restaurant"}
                </p>
                <p className="mt-1 text-sm font-medium text-zinc-300">
                  {closingRestaurant
                    ? "Logging out all employees…"
                    : "Checking orders and tables…"}
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
