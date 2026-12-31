"use client";

import React, { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search, Clock, ChevronRight, X,
  Receipt, ShoppingBag, Loader2, ArrowLeft, RefreshCw,
  DollarSign, Wallet, CreditCard, Banknote, Gift, User, Users, UtensilsCrossed, Printer, Pencil,
  ArrowRight, ArrowRightLeft, Eye, EyeOff
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useSocket } from "@/components/providers/SocketProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import SalesNavMenuButton from "@/components/employee/SalesNavMenuButton";
import PrintPreviewModal from "@/components/receipts/PrintPreviewModal";
import SplitPrintBillModal from "@/components/sales/SplitPrintBillModal";
import OrderDetailsSidebar from "@/components/sales/OrderDetailsSidebar";
import ShiftOrderSidebar from "@/components/sales/ShiftOrderSidebar";
import {
  getOrderLocationLabel,
  getOrderTypeLabel,
  getOrderTypeBadgeClass,
  getOrderPartyLabel,
  shouldShowTable,
} from "@/utils/orderDisplay";
import { isOfferItem } from "@/utils/offerDetails";
import {
  formatSeatLabel,
  getOrderBillCount,
  groupItemsBySeat,
  isSeatWiseSplit,
  normalizeSeatNumber,
} from "@/lib/orders/seatHelpers";
import { resolveSplitTenders, resolveTenders } from "@/lib/eod/eodHelpers";
import { formatTimeInRestaurantTz } from "@/lib/restaurantTime";

const STATUSES = ["All", "PENDING", "CONFIRMED", "CANCELLED", "WAIVED", "PAID", "ONLINE"];
const STATUS_RANK = {
  PENDING: 0,
  CONFIRMED: 1,
  COMPLETED: 2,
  PAID: 2,
  WAIVED: 3,
  CANCELLED: 4,
};

function normalizeTodayTab(raw) {
  const value = String(raw || "").trim().toUpperCase();
  if (!value) return "All";
  if (value === "ALL") return "All";
  return STATUSES.includes(value) ? value : "All";
}

function getPlacerName(order) {
  if (order.processedByName) return order.processedByName;
  const p = order.processedBy;
  if (p && typeof p === "object") {
    return p.name || [p.firstName, p.lastName].filter(Boolean).join(" ") || null;
  }
  return null;
}

function getOrderGrandTotal(order) {
  return Number(order?.totalAmount || 0) + Number(order?.tipAmount || 0);
}

function getOrderSortRank(order) {
  const status = String(order?.status || "").toUpperCase();
  if (status === "COMPLETED" && !isOrderPaid(order)) return 1;
  return STATUS_RANK[status] ?? 9;
}

function isOrderPaid(order) {
  return order?.paymentStatus === "PAID" || order?.status === "PAID";
}

function getPaymentType(order) {
  if (String(order?.status || "").toUpperCase() === "WAIVED") {
    return {
      label: "Waived",
      Icon: Wallet,
      className: "bg-surface-muted text-foreground border-border",
    };
  }

  const rawMethod = String(order?.paymentMethod || "").trim();
  const lower = rawMethod.toLowerCase();
  const giftAmount = Number(order?.giftcardUsedAmount || 0);
  const usedGiftCard = giftAmount > 0 || Boolean(order?.giftcardCode);

  const isPaid = (order?.paymentStatus || "").toUpperCase() === "PAID" || (order?.status || "").toUpperCase() === "PAID";
  if ((!rawMethod || lower === "unpaid") && !usedGiftCard && !isPaid) {
    return {
      label: "Unpaid",
      Icon: Wallet,
      className: "bg-rose-50 text-rose-700 border-rose-200",
    };
  }

  // 1. Detect Gift Card
  const hasGift = usedGiftCard || /\bgift\b/i.test(lower);

  // 2. Detect Cash
  const cashAmount = order?.cashAmount != null ? Number(order.cashAmount) : null;
  const hasCash = (cashAmount != null && cashAmount > 0) || /\bcash\b/i.test(lower);

  // 3. Detect Card (ignore "card" if strictly inside "gift card")
  const methodWithoutGift = lower
    .replace(/gift\s*card/gi, "")
    .replace(/\bgift\b/gi, "");
  const cardAmount = order?.cardAmount != null ? Number(order.cardAmount) : null;
  const hasCard =
    (cardAmount != null && cardAmount > 0) ||
    /\bcard\b/i.test(methodWithoutGift) ||
    /\b(visa|mastercard|debit|interac)\b/i.test(lower);

  // 4. Extract Card Brand
  let cardBrand = null;
  if (hasCard) {
    const brandMatch = rawMethod.match(
      /\b(visa|mastercard|debit|interac)\b/i,
    );
    if (brandMatch) {
      const b = brandMatch[1].toLowerCase();
      if (b === "visa") cardBrand = "Visa";
      else if (b === "mastercard") cardBrand = "Mastercard";
      else if (b === "debit") cardBrand = "Debit";
      else if (b === "interac") cardBrand = "Interac";
    } else {
      const dashMatch = rawMethod.match(/card\s*[-·:]\s*([A-Za-z0-9]+)/i);
      if (dashMatch && dashMatch[1]) {
        const val = dashMatch[1].trim();
        if (!/^(cash|gift|card)$/i.test(val)) {
          cardBrand = val;
        }
      }
    }
  }

  // Case A: Triple Split (Gift + Card + Cash)
  if (hasGift && hasCard && hasCash) {
    return {
      label: "Gift + Card + Cash",
      Icon: Gift,
      className: "bg-violet-50 text-violet-700 border-violet-200",
    };
  }

  // Case B: Split Gift + Card
  if (hasGift && hasCard) {
    const cardPart = cardBrand ? `Card (${cardBrand})` : "Card";
    return {
      label: `Gift + ${cardPart}`,
      Icon: Gift,
      className: "bg-violet-50 text-violet-700 border-violet-200",
    };
  }

  // Case C: Split Gift + Cash
  if (hasGift && hasCash) {
    return {
      label: "Gift + Cash",
      Icon: Gift,
      className: "bg-violet-50 text-violet-700 border-violet-200",
    };
  }

  // Case D: Gift Card Only
  if (hasGift) {
    return {
      label: "Gift Card",
      Icon: Gift,
      className: "bg-violet-50 text-violet-700 border-violet-200",
    };
  }

  // Case E: Split Card + Cash
  if (hasCard && hasCash) {
    const cardPart = cardBrand ? `Card (${cardBrand})` : "Card";
    return {
      label: `${cardPart} + Cash`,
      Icon: CreditCard,
      className: "bg-secondary-soft text-foreground border-secondary-border",
    };
  }

  // Case F: Card Only
  if (hasCard) {
    return {
      label: cardBrand ? `Card · ${cardBrand}` : "Card",
      Icon: CreditCard,
      className: "bg-secondary-soft text-foreground border-secondary-border",
    };
  }

  // Case G: Cash Only
  if (hasCash) {
    return {
      label: "Cash",
      Icon: Banknote,
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }

  let fallbackLabel = rawMethod || "Other";
  if (/cash/i.test(fallbackLabel) && /card/i.test(fallbackLabel)) {
    fallbackLabel = "Card + Cash";
  }

  return {
    label: fallbackLabel,
    Icon: Wallet,
    className: "bg-surface-muted text-foreground border-border",
  };
}

function localDateString(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function TodayOrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100vh-60px)] w-full items-center justify-center bg-surface-muted">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <TodayOrdersPageContent />
    </Suspense>
  );
}

function TodayOrdersPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { socket } = useSocket();
  const { user } = useAuth();
  const canEditOrders = [
    "ADMIN",
    "SUPER ADMIN",
    "MASTER TERMINAL",
    "MANAGER",
    "MANAGER TERMINAL",
  ].includes(String(user?.role || "").trim().toUpperCase());
  const [activeTab, setActiveTab] = useState(() =>
    normalizeTodayTab(searchParams.get("tab")),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [isShiftSidebarOpen, setIsShiftSidebarOpen] = useState(false);

  const canShiftOrder = Boolean(
    selectedOrder?._id &&
      selectedOrder?.tableSession &&
      Array.isArray(selectedOrder?.items) &&
      selectedOrder.items.length > 0 &&
      !["PAID", "CANCELLED", "WAIVED"].includes(
        String(selectedOrder?.status || "").toUpperCase(),
      ) &&
      String(selectedOrder?.paymentStatus || "").toUpperCase() !== "PAID",
  );
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isSplitPrintModalOpen, setIsSplitPrintModalOpen] = useState(false);
  const [printBillSlips, setPrintBillSlips] = useState(null);
  const [printType, setPrintType] = useState("kot");
  const [isPrePaymentPrint, setIsPrePaymentPrint] = useState(false);
  const [pendingReleaseAfterPrint, setPendingReleaseAfterPrint] =
    useState(false);
  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);
  const [isReleasingTable, setIsReleasingTable] = useState(false);
  const [releaseOrder, setReleaseOrder] = useState(null);
  const [isWaiveModalOpen, setIsWaiveModalOpen] = useState(false);
  const [waiveStep, setWaiveStep] = useState("REASON"); // "REASON" | "PASSWORD"
  const [waiveReason, setWaiveReason] = useState("");
  const [waivePassword, setWaivePassword] = useState("");
  const [showWaivePassword, setShowWaivePassword] = useState(true);
  const [waiveError, setWaiveError] = useState("");
  const [isWaiving, setIsWaiving] = useState(false);
  const [isApprovingOnline, setIsApprovingOnline] = useState(false);
  const [isSendingOnlineKot, setIsSendingOnlineKot] = useState(false);
  const [isMarkingOnlineReady, setIsMarkingOnlineReady] = useState(false);

  const [selectedDate, setSelectedDate] = useState(() => localDateString(0));
  const todayStr = localDateString(0);
  const yesterdayStr = localDateString(-1);
  const isViewingToday = selectedDate === todayStr;

  const fetchOrders = useCallback(async ({ silent = false } = {}) => {
    await Promise.resolve();
    if (silent) setRefreshing(true);
    try {
      const url = isViewingToday
        ? "/api/orders/employee?today=true"
        : `/api/orders/employee?date=${encodeURIComponent(selectedDate)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        const next = data.data || [];
        setOrders(next);
        setSelectedOrder((prev) => {
          if (!prev) return null;
          return next.find((o) => o._id === prev._id) || null;
        });
      }
    } catch (err) {
      toast.error("Failed to fetch orders.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isViewingToday, selectedDate]);

  useEffect(() => {
    let ignore = false;
    const run = async () => {
      await fetchOrders();
    };
    run();
    return () => {
      ignore = true;
    };
  }, [fetchOrders]);

  useEffect(() => {
    setActiveTab(normalizeTodayTab(searchParams.get("tab")));
  }, [searchParams]);

  const selectTab = useCallback(
    (status) => {
      const next = normalizeTodayTab(status);
      setActiveTab(next);
      const params = new URLSearchParams(searchParams.toString());
      if (next === "All") {
        params.delete("tab");
      } else {
        params.set("tab", next);
      }
      const query = params.toString();
      router.replace(query ? `/sales/today?${query}` : "/sales/today", {
        scroll: false,
      });
    },
    [router, searchParams],
  );

  useEffect(() => {
    if (!socket) return;

    const onOrderOrTableChange = () => {
      fetchOrders({ silent: true });
    };

    socket.on("table:released", onOrderOrTableChange);
    socket.on("table:updated", onOrderOrTableChange);
    socket.on("order:created", onOrderOrTableChange);
    socket.on("order:updated", onOrderOrTableChange);
    socket.on("payment:completed", onOrderOrTableChange);

    return () => {
      socket.off("table:released", onOrderOrTableChange);
      socket.off("table:updated", onOrderOrTableChange);
      socket.off("order:created", onOrderOrTableChange);
      socket.off("order:updated", onOrderOrTableChange);
      socket.off("payment:completed", onOrderOrTableChange);
    };
  }, [socket, fetchOrders]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchOrders({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [fetchOrders]);

  const stats = useMemo(() => {
    const valid = orders.filter((o) => o.status !== "CANCELLED" && o.status !== "WAIVED");
    const totalOrders = valid.reduce((sum, o) => sum + getOrderBillCount(o), 0);
    const totalSales = valid.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);
    const avgOrderValue = totalOrders > 0 ? totalSales / totalOrders : 0;
    const tipsEarned = valid.reduce((sum, o) => sum + Number(o.tipAmount || 0), 0);
    return [
      { label: "Total Sales", short: "Sales", value: `$${totalSales.toFixed(2)}`, icon: DollarSign },
      { label: "Total Orders", short: "Orders", value: totalOrders.toString(), icon: ShoppingBag },
      { label: "Avg Order Value", short: "Avg", value: `$${avgOrderValue.toFixed(2)}`, icon: Receipt },
      { label: "Tips Earned", short: "Tips", value: `$${tipsEarned.toFixed(2)}`, icon: Wallet },
    ];
  }, [orders]);

  const paymentStats = useMemo(() => {
    const paid = orders.filter(
      (o) =>
        o.status !== "CANCELLED" &&
        o.status !== "WAIVED" &&
        isOrderPaid(o)
    );
    const totals = { cash: 0, card: 0, gift: 0 };
    const counts = { cash: 0, card: 0, gift: 0 };

    paid.forEach((order) => {
      // Same tender split as EOD / financial reports (handles Cash + Card).
      const { cash, card, giftCard } = resolveTenders(order);
      if (cash > 0) totals.cash += cash;
      if (card > 0) totals.card += card;
      if (giftCard > 0) totals.gift += giftCard;

      const seatSplits = (Array.isArray(order?.paymentSplits) ? order.paymentSplits : []).filter(
        isSeatWiseSplit
      );
      if (seatSplits.length > 0) {
        seatSplits.forEach((split) => {
          const st = resolveSplitTenders(split);
          if (st.cash > 0) counts.cash += 1;
          if (st.card > 0) counts.card += 1;
          if (st.giftCard > 0) counts.gift += 1;
        });
      } else {
        if (cash > 0) counts.cash += 1;
        if (card > 0) counts.card += 1;
        if (giftCard > 0) counts.gift += 1;
      }
    });

    return [
      {
        key: "cash",
        label: "Cash",
        value: `$${totals.cash.toFixed(2)}`,
        count: counts.cash,
        icon: Banknote,
        iconColor: "text-emerald-600",
      },
      {
        key: "card",
        label: "Card",
        value: `$${totals.card.toFixed(2)}`,
        count: counts.card,
        icon: CreditCard,
        iconColor: "text-secondary",
      },
      {
        key: "gift",
        label: "Gift",
        value: `$${totals.gift.toFixed(2)}`,
        count: counts.gift,
        icon: Gift,
        iconColor: "text-violet-600",
      },
    ];
  }, [orders]);

  const priorDayPendingCount = useMemo(() => {
    return orders.filter((o) => o.isPriorDay && !isOrderPaid(o)).length;
  }, [orders]);

  const getStatusColor = (status) => {
    switch (status?.toUpperCase()) {
      case "PENDING": return "bg-amber-100 text-amber-700";
      case "CONFIRMED": return "bg-emerald-100 text-emerald-700";
      case "CANCELLED": return "bg-destructive-soft text-destructive";
      case "WAIVED": return "bg-surface-muted text-foreground";
      case "PAID": return "bg-secondary-soft text-secondary";
      case "COMPLETED": return "bg-emerald-100 text-emerald-700";
      default: return "bg-surface-muted text-foreground";
    }
  };

  const getPaymentColor = (paymentStatus) => {
    switch (paymentStatus?.toUpperCase()) {
      case "PAID": return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "PARTIAL": return "bg-amber-100 text-amber-800 border-amber-200";
      case "REFUNDED": return "bg-destructive-soft text-red-800 border-destructive/35";
      default: return "bg-rose-100 text-rose-800 border-rose-200";
    }
  };

  const getTypeIcon = (order) => {
    const source = order?.source || "POS";
    if (source === "ONLINE") return <ShoppingBag className="w-6 h-6 text-white" />;
    if (source === "STAFF") return <Users className="w-6 h-6 text-white" />;
    if (source === "WALK_IN") return <User className="w-6 h-6 text-white" />;
    if (order?.tableSession || order?.tableNo) {
      return <UtensilsCrossed className="w-6 h-6 text-white" />;
    }
    return <Receipt className="w-6 h-6 text-white" />;
  };

  const getTypeIconBg = (order) => {
    const source = order?.source || "POS";
    if (source === "WALK_IN") return "bg-yellow-500 text-primary-foreground border border-primary-border";
    if (source === "STAFF") return "bg-indigo-500 text-white";
    if (source === "ONLINE") return "bg-blue-500 text-primary-foreground border border-secondary-border";
    if (order?.tableSession || order?.tableNo) return "bg-emerald-500 text-white";
    return "bg-primary text-primary-foreground border border-primary-border";
  };

  const filteredOrders = orders
    .filter((o) => {
      const matchesTab =
        activeTab === "All"
          ? true
          : activeTab === "ONLINE"
            ? o.source === "ONLINE"
            : o.status?.toUpperCase() === activeTab;
      const placer = getPlacerName(o) || "";
      const typeLabel = getOrderTypeLabel(o);
      const searchString = `${o.orderNumber || ""} ${o.tableNo || ""} ${o.guestName || ""} ${o.partyName || ""} ${o.source || ""} ${typeLabel} ${placer}`.toLowerCase();
      const matchesSearch = searchString.includes(searchQuery.toLowerCase());
      return matchesTab && matchesSearch;
    })
    .sort((a, b) => {
      const rankA = getOrderSortRank(a);
      const rankB = getOrderSortRank(b);
      if (rankA !== rankB) return rankA - rankB;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

  const closePanel = () => {
    setSelectedOrder(null);
    setIsReleaseModalOpen(false);
    setReleaseOrder(null);
    setPendingReleaseAfterPrint(false);
    setIsPrintModalOpen(false);
    setIsSplitPrintModalOpen(false);
    setPrintBillSlips(null);
    setIsWaiveModalOpen(false);
    setWaiveStep("REASON");
    setWaiveReason("");
    setWaivePassword("");
    setWaiveError("");
  };

  const getOrderSessionId = (order) => {
    const session = order?.tableSession;
    if (!session) return null;
    if (typeof session === "object") return session._id || session.id || null;
    return session;
  };

  const handleStayAfterPayment = () => {
    setIsReleaseModalOpen(false);
    setReleaseOrder(null);
  };

  const handleReleaseTable = async (shouldRelease) => {
    if (!shouldRelease) {
      handleStayAfterPayment();
      return;
    }

    const sessionId = getOrderSessionId(releaseOrder || selectedOrder);
    if (!sessionId) {
      toast.error("No table session found for this order.");
      handleStayAfterPayment();
      return;
    }

    try {
      setIsReleasingTable(true);
      const res = await fetch("/api/sales/sessions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, action: "RELEASE" }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Table released.");
        setIsReleaseModalOpen(false);
        setReleaseOrder(null);
        setSelectedOrder((prev) =>
          prev
            ? {
              ...prev,
              isSessionOpen: false,
              sessionStatus: "RELEASED",
              tableSession:
                typeof prev.tableSession === "object"
                  ? { ...prev.tableSession, isSessionOpen: false, status: "RELEASED" }
                  : prev.tableSession,
            }
            : null,
        );
        await fetchOrders({ silent: true });
      } else {
        if (json.message && json.message.toLowerCase().includes("already released")) {
          toast.info("Table is already released.");
          setIsReleaseModalOpen(false);
          setReleaseOrder(null);
          setSelectedOrder((prev) =>
            prev
              ? {
                ...prev,
                isSessionOpen: false,
                sessionStatus: "RELEASED",
                tableSession:
                  typeof prev.tableSession === "object"
                    ? { ...prev.tableSession, isSessionOpen: false, status: "RELEASED" }
                    : prev.tableSession,
              }
              : null,
          );
          await fetchOrders({ silent: true });
        } else {
          toast.error(json.message || "Failed to release table.");
        }
      }
    } catch (err) {
      toast.error("Failed to release table.");
    } finally {
      setIsReleasingTable(false);
    }
  };

  const openWaiveModal = () => {
    setWaiveStep("REASON");
    setWaiveReason("");
    setWaivePassword("");
    setWaiveError("");
    setIsWaiveModalOpen(true);
  };

  const handleWaiveBill = async () => {
    if (!selectedOrder?._id) return;
    const reason = waiveReason.trim();
    if (!reason) {
      toast.error("Please enter a reason for waiving this bill.");
      return;
    }
    const password = waivePassword.trim();
    if (!password) {
      setWaiveError("Please enter the waive off password.");
      return;
    }

    try {
      setIsWaiving(true);
      setWaiveError("");
      const res = await fetch("/api/orders/employee", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: selectedOrder._id,
          action: "waive",
          reason,
          password,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        setWaiveError(json.message || "Failed to waive bill.");
        toast.error(json.message || "Failed to waive bill.");
        return;
      }

      const updated = json.data;
      setSelectedOrder((prev) => ({ ...(prev || {}), ...updated }));
      setIsWaiveModalOpen(false);
      setWaiveStep("REASON");
      setWaiveReason("");
      setWaivePassword("");
      setWaiveError("");
      toast.success(
        updated?.sessionReleased
          ? "Bill waived, KOT sent to kitchen, and table released."
          : "Bill waived and KOT sent to kitchen."
      );
      await fetchOrders({ silent: true });
    } catch (err) {
      setWaiveError("Failed to waive bill.");
      toast.error("Failed to waive bill.");
    } finally {
      setIsWaiving(false);
    }
  };

  const isOnlineOrder = selectedOrder?.source === "ONLINE";
  const orderStatusUpper = String(selectedOrder?.status || "").toUpperCase();
  const onlinePickup = useMemo(() => {
    if (!isOnlineOrder || !selectedOrder?.specialNote) return null;
    const m = String(selectedOrder.specialNote).match(
      /\[PICKUP\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\]/i
    );
    if (!m) return null;
    const [, date, time] = m;
    const [hh, mm] = time.split(":").map(Number);
    const period = hh >= 12 ? "PM" : "AM";
    const h12 = hh % 12 || 12;
    return {
      date,
      time,
      label: `${h12}:${String(mm).padStart(2, "0")} ${period}`,
      note: String(selectedOrder.specialNote)
        .replace(/\[PICKUP\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\]\s*/i, "")
        .trim(),
    };
  }, [isOnlineOrder, selectedOrder?.specialNote]);

  const canApproveOnline =
    isOnlineOrder &&
    orderStatusUpper === "PENDING" &&
    !isOrderPaid(selectedOrder);
  const canSendOnlineKot =
    isOnlineOrder &&
    orderStatusUpper === "CONFIRMED" &&
    !selectedOrder?.onlineKotSentAt &&
    !isOrderPaid(selectedOrder);
  const canMarkOnlineReady =
    isOnlineOrder &&
    orderStatusUpper === "CONFIRMED" &&
    Boolean(selectedOrder?.onlineKotSentAt) &&
    !selectedOrder?.onlineReadyAt &&
    !isOrderPaid(selectedOrder);
  const canPayOnline =
    isOnlineOrder &&
    (orderStatusUpper === "COMPLETED" || Boolean(selectedOrder?.onlineReadyAt)) &&
    !isOrderPaid(selectedOrder) &&
    !["CANCELLED", "WAIVED"].includes(orderStatusUpper);
  const canReprintOnlineKot =
    isOnlineOrder &&
    Boolean(selectedOrder?.onlineKotSentAt) &&
    !["CANCELLED", "WAIVED"].includes(orderStatusUpper);

  const canPayRegular =
    Boolean(selectedOrder) &&
    !isOnlineOrder &&
    !isOrderPaid(selectedOrder) &&
    ["PENDING", "CONFIRMED"].includes(orderStatusUpper);
  const canWaive =
    Boolean(selectedOrder) &&
    !isOrderPaid(selectedOrder) &&
    (["PENDING", "CONFIRMED"].includes(orderStatusUpper) ||
      (isOnlineOrder && orderStatusUpper === "COMPLETED"));
  const showPayNow = canPayRegular || canPayOnline;
  const canPrintPrePaymentBill =
    Boolean(selectedOrder?._id) &&
    !isOrderPaid(selectedOrder) &&
    !["CANCELLED", "WAIVED"].includes(orderStatusUpper);

  const handlePrintBill = () => {
    if (!selectedOrder?._id) return;
    setIsSplitPrintModalOpen(true);
  };

  const handleConfirmSplitPrintSlips = (slips) => {
    setIsSplitPrintModalOpen(false);
    setPrintBillSlips(Array.isArray(slips) && slips.length > 0 ? slips : null);
    setPrintType("customer");
    setIsPrePaymentPrint(true);
    setPendingReleaseAfterPrint(false);
    setIsPrintModalOpen(true);
  };

  const handleApproveOnline = async () => {
    if (!selectedOrder?._id || isApprovingOnline) return;
    setIsApprovingOnline(true);
    try {
      const res = await fetch("/api/orders/employee", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: selectedOrder._id,
          action: "approve-online",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to approve order");
      }
      setSelectedOrder((prev) => ({ ...(prev || {}), ...json.data }));
      toast.success("Online order approved. You can send KOT next.");
      await fetchOrders({ silent: true });
    } catch (err) {
      toast.error(err.message || "Failed to approve online order");
    } finally {
      setIsApprovingOnline(false);
    }
  };

  const handleSendOnlineKot = async () => {
    if (!selectedOrder?._id || isSendingOnlineKot) return;
    setIsSendingOnlineKot(true);
    try {
      const res = await fetch("/api/orders/employee", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: selectedOrder._id,
          action: "send-online-kot",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to create KOT");
      }
      setSelectedOrder((prev) => ({ ...(prev || {}), ...json.data }));
      toast.success("Kitchen ticket created. Mark ready when food is done.");
      await fetchOrders({ silent: true });
      setPrintType("kot");
      setIsPrePaymentPrint(false);
      setPendingReleaseAfterPrint(false);
      setIsPrintModalOpen(true);
    } catch (err) {
      toast.error(err.message || "Failed to send kitchen ticket");
    } finally {
      setIsSendingOnlineKot(false);
    }
  };

  const handleMarkOnlineReady = async () => {
    if (!selectedOrder?._id || isMarkingOnlineReady) return;
    setIsMarkingOnlineReady(true);
    try {
      const res = await fetch("/api/orders/employee", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: selectedOrder._id,
          action: "mark-online-ready",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to mark ready");
      }
      setSelectedOrder((prev) => ({ ...(prev || {}), ...json.data }));
      toast.success("Guest notified — order is ready for pickup.");
      await fetchOrders({ silent: true });
    } catch (err) {
      toast.error(err.message || "Failed to mark order ready");
    } finally {
      setIsMarkingOnlineReady(false);
    }
  };

  const isTableSessionOpen =
    Boolean(
      selectedOrder?.isSessionOpen ||
      (typeof selectedOrder?.tableSession === "object" && selectedOrder.tableSession?.isSessionOpen),
    ) &&
    selectedOrder?.sessionStatus !== "RELEASED" &&
    selectedOrder?.tableSession?.status !== "RELEASED";

  const canReleaseTable =
    Boolean(selectedOrder) &&
    !isOnlineOrder &&
    isOrderPaid(selectedOrder) &&
    Boolean(getOrderSessionId(selectedOrder)) &&
    isTableSessionOpen &&
    orderStatusUpper !== "CANCELLED" &&
    orderStatusUpper !== "WAIVED";

  const openPaymentModal = () => {
    if (!selectedOrder?._id) return;
    const sessionId = getOrderSessionId(selectedOrder);
    const q = new URLSearchParams();
    if (sessionId) q.set("sessionId", String(sessionId));
    q.set("returnTo", "/sales/today");
    router.push(`/sales/payment/${selectedOrder._id}?${q.toString()}`);
  };
  const releaseTableLabel =
    releaseOrder?.tableNo ||
    selectedOrder?.tableNo ||
    "";

  return (
    <div className="h-full min-h-0 flex overflow-hidden bg-surface-muted font-sans">

      {/* MAIN LIST AREA */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">

        {/* HEADER & FILTERS */}
        <div className="bg-surface px-4 py-3 border-b border-border shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <SalesNavMenuButton className="h-10 w-10" />
              <Button variant="ghost" onClick={() => router.push("/floor")} className="h-10 px-2 border bg-destructive hover:bg-destructive-hover text-white shrink-0">
                <ArrowLeft className="w-4 h-4 mr-1" /> Floor
              </Button>
              <h1 className="text-xl font-bold text-foreground leading-none truncate py-1">
                {isViewingToday
                  ? "Today's Orders"
                  : selectedDate === yesterdayStr
                    ? "Yesterday's Orders"
                    : `Orders · ${selectedDate}`}
              </h1>
            </div>

            <div className="flex flex-wrap gap-2 items-center shrink-0">
              <div className="flex items-center gap-1 rounded-xl border border-border bg-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setSelectedDate(todayStr);
                  }}
                  className={`h-8 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                    isViewingToday
                      ? "bg-primary text-white"
                      : "text-muted-foreground hover:bg-surface-muted"
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setSelectedDate(yesterdayStr);
                  }}
                  className={`h-8 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                    selectedDate === yesterdayStr
                      ? "bg-primary text-white"
                      : "text-muted-foreground hover:bg-surface-muted"
                  }`}
                >
                  Yesterday
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  max={todayStr}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    setLoading(true);
                    setSelectedDate(e.target.value);
                  }}
                  aria-label="Filter orders by date"
                  className="h-8 rounded-lg border border-border bg-surface px-2 text-xs font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
              <Button
                variant="outline"
                className="h-10 rounded-xl border-border px-4"
                onClick={() => fetchOrders({ silent: true })}
                disabled={refreshing || loading}
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""} sm:mr-2`} />
                <span className="hidden sm:inline">Refresh</span>
              </Button>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search ID, name, table..."
                  className="pl-9 w-40 md:w-56 bg-surface-muted border border-primary font-semibold rounded-xl h-10 text-sm focus-visible:ring-1 focus-visible:ring-ring"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            <div className="grid grid-cols-7 gap-2 min-w-[820px] h-20">
              {stats.map((stat) => (
                <div key={stat.label} className="flex items-center gap-2.5 rounded-xl border border-zinc-500 bg-surface-muted px-3 py-2.5 min-w-0">
                  <div className="p-2 bg-primary text-white rounded-lg shrink-0">
                    <stat.icon className="w-6 h-6 text-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-foreground uppercase tracking-wide truncate">{stat.short}</p>
                    <p className="text-lg font-bold text-foreground leading-tight tabular-nums truncate">{loading ? "—" : stat.value}</p>
                  </div>
                </div>
              ))}
              {paymentStats.map((stat) => (
                <div key={stat.key} className="flex items-center gap-2.5 rounded-xl border border-zinc-500 bg-surface-muted px-3 py-2.5 min-w-0">
                  <div className={`p-2 rounded-lg shrink-0 bg-primary text-white ${stat.iconColor}`}>
                    <stat.icon className="w-6 h-6 text-foreground" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-foreground uppercase tracking-wide truncate">
                      {stat.label}
                      {!loading && <span className="normal-case tracking-normal text-foreground"> · {stat.count}</span>}
                    </p>
                    <p className="text-lg font-bold text-foreground leading-tight tabular-nums truncate">{loading ? "—" : stat.value}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => selectTab(status)}
                className={`px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-colors ${activeTab === status
                    ? "bg-secondary text-white shadow-sm"
                    : "bg-surface-muted text-foreground border hover:bg-zinc-300"
                  }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* LIST */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4">
          <div className="max-w-5xl mx-auto space-y-3">
            {priorDayPendingCount > 0 && (
              <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900 font-semibold shadow-xs">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Showing {priorDayPendingCount} pending order{priorDayPendingCount === 1 ? "" : "s"} carried over from previous days.
                </span>
              </div>
            )}
            {loading ? (
              <div className="flex justify-center items-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="text-center py-20 bg-surface rounded-2xl border border-border border-dashed">
                <ShoppingBag className="w-12 h-12 text-muted-foreground/60 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-foreground">
                  {isViewingToday
                    ? "No orders found today"
                    : `No orders found for ${selectedDate}`}
                </h3>
                <p className="text-muted-foreground text-sm mt-1">
                  {isViewingToday
                    ? "Orders placed today will appear here."
                    : "Try selecting another date."}
                </p>
              </div>
            ) : (
              filteredOrders.map((order) => {
                const placerName = getPlacerName(order);
                const tip = Number(order.tipAmount || 0);
                const paymentType = getPaymentType(order);
                const PaymentIcon = paymentType.Icon;
                const orderTypeLabel = getOrderTypeLabel(order);
                const partyLabel = getOrderPartyLabel(order);
                const locationLabel = getOrderLocationLabel(order);
                const offerItems = (order.items || []).filter(isOfferItem);
                const firstOfferName = offerItems.length > 0 ? offerItems[0].name : null;
                const seatGroups = groupItemsBySeat(order.items || []);
                const hasSeatAssignments = seatGroups.some(
                  (g) => normalizeSeatNumber(g.seatNumber) != null,
                );
                return (
                  <div
                    key={order._id}
                    onClick={() => setSelectedOrder(order)}
                    className={`bg-surface p-4 rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 group ${selectedOrder?._id === order._id
                        ? "border-primary ring-1 ring-primary shadow-md"
                        : "border-border hover:border-primary/60 hover:shadow-sm"
                      }`}
                  >
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${getTypeIconBg(order)}`}>
                        {getTypeIcon(order)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-foreground">Order #{order.orderNumber}</span>
                          {order.isPriorDay && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-amber-300 bg-amber-50 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                              Previous Day
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[12px] font-bold uppercase tracking-wider ${getOrderTypeBadgeClass(order)}`}
                          >
                            {orderTypeLabel}
                          </span>
                          {firstOfferName && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-primary-border bg-primary-soft text-[12px] font-bold uppercase tracking-wider text-foreground">
                              <Gift className="w-3 h-3" />
                              Offer
                            </span>
                          )}
                          {hasSeatAssignments && (
                            <div className="inline-flex items-center gap-1 flex-nowrap overflow-hidden">
                              {seatGroups.slice(0, 4).map((group, gIdx) => {
                                const count = group.items.length;
                                const seatNum = normalizeSeatNumber(group.seatNumber);
                                const shortLabel = seatNum != null ? `S${seatNum}` : "Tbl";
                                return (
                                  <span
                                    key={group.seatNumber ?? `table-${gIdx}`}
                                    title={`${formatSeatLabel(group.seatNumber)}: ${count} ${count === 1 ? "item" : "items"}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/80 px-1.5 py-0.5 text-[13px] font-bold text-indigo-800 whitespace-nowrap"
                                  >
                                    <span>{shortLabel}</span>
                                    <span className="text-black">·</span>
                                    <span className="text-indigo-950">{count}</span>
                                  </span>
                                );
                              })}
                              {seatGroups.length > 4 && (
                                <span
                                  title={seatGroups
                                    .slice(4)
                                    .map((g) => `${formatSeatLabel(g.seatNumber)}: ${g.items.length}`)
                                    .join(", ")}
                                  className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-100/70 px-1.5 py-0.5 text-[11px] font-bold text-indigo-800 whitespace-nowrap"
                                >
                                  +{seatGroups.length - 4}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap mt-0.5">
                          <span className="font-bold text-muted-foreground">{locationLabel}</span>
                          {partyLabel && (
                            <>
                              <span className="w-1 h-1 rounded-full bg-zinc-300"></span>
                              <span className="font-semibold text-muted-foreground">{partyLabel}</span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-sm font-semibold text-muted-foreground mt-1 uppercase tracking-wider flex-wrap">
                          <span className="flex items-center gap-1">
                            <Clock className="w-4 h-4" />{" "}
                            {formatTimeInRestaurantTz(order.createdAt)}
                          </span>
                          {placerName && <span className="normal-case tracking-normal">{placerName}</span>}
                          <span>{order.items?.length || 0} Items</span>
                          {tip > 0 && <span className="text-foreground normal-case tracking-normal">Tip ${tip.toFixed(2)}</span>}
                        </div>
                       
                      </div>
                    </div>

                    <div className="flex items-center gap-3 sm:gap-4 justify-between sm:justify-end border-t sm:border-none pt-3 sm:pt-0 border-border mt-2 sm:mt-0">
                      <div className="text-right">
                        <div className="font-bold text-lg text-foreground">${getOrderGrandTotal(order).toFixed(2)}</div>
                      </div>
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${paymentType.className}`}>
                        <PaymentIcon className="w-3.5 h-3.5 shrink-0" />
                        {paymentType.label}
                      </span>
                      <Badge className={`${getStatusColor(order.status)} px-3 py-1 text-[11px] font-bold uppercase text-foreground tracking-wider border shadow-none`}>
                        {order.status}
                      </Badge>
                      <ChevronRight className="w-5 h-5 text-foreground group-hover:text-primary transition-colors hidden sm:block" />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>


      <OrderDetailsSidebar
        order={selectedOrder}
        onClose={closePanel}
        showBackdrop
        statusBadgeClass={(o) => getStatusColor(o?.status)}
        paymentBadgeClass={(s) => getPaymentColor(s)}
        onlinePickup={onlinePickup}
        actions={[
          canApproveOnline && {
            key: "approve-online",
            label: "Approve Online",
            onClick: handleApproveOnline,
            loading: isApprovingOnline,
            className: "bg-emerald-600 hover:bg-emerald-700 text-white",
          },
          canSendOnlineKot && {
            key: "send-online-kot",
            label: "Create KOT",
            onClick: handleSendOnlineKot,
            loading: isSendingOnlineKot,
            className: "bg-secondary hover:bg-secondary-hover text-white",
          },
          canMarkOnlineReady && {
            key: "mark-online-ready",
            label: "Mark Ready",
            onClick: handleMarkOnlineReady,
            loading: isMarkingOnlineReady,
            className: "bg-secondary hover:bg-secondary-hover text-white",
          },
          canReprintOnlineKot && {
            key: "reprint-kot",
            label: "Reprint KOT",
            variant: "outline",
            onClick: () => {
              setPrintType("kot");
              setIsPrePaymentPrint(false);
              setPendingReleaseAfterPrint(false);
              setIsPrintModalOpen(true);
            },
            className: "border border-outline-border bg-outline text-outline-foreground hover:bg-outline-hover",
          },
          canEditOrders &&
            selectedOrder?._id && {
              key: "edit-order",
              label: "Edit Order",
              icon: Pencil,
              onClick: () =>
                router.push(
                  `/sales/edit-order/${selectedOrder._id}?returnTo=${encodeURIComponent("/sales/today")}`,
                ),
              className: "border border-secondary-border bg-secondary hover:bg-secondary-hover text-secondary-foreground",
            },
          showPayNow && {
            key: "pay-now",
            label: canPayOnline ? "Pay / Print Bill" : "Pay Now",
            onClick: openPaymentModal,
            className: "border border-destructive-border bg-destructive hover:bg-destructive-hover text-destructive-foreground",
          },
          canPrintPrePaymentBill && {
            key: "print-bill",
            label: "Print Bill",
            icon: Printer,
            onClick: handlePrintBill,
            className: "border border-primary-border bg-primary hover:bg-primary-hover text-primary-foreground",
          },
          canWaive && {
            key: "waive",
            label: "Waive Off",
            variant: "outline",
            onClick: openWaiveModal,
            className:
              "border border-outline-border bg-outline text-outline-foreground hover:bg-outline-hover",
          },
          canShiftOrder && {
            key: "shift-order",
            label: "Shift Order",
            icon: ArrowRightLeft,
            onClick: () => setIsShiftSidebarOpen(true),
            className: "border border-secondary-border bg-secondary hover:bg-secondary-hover text-secondary-foreground",
          },
          canReleaseTable && {
            key: "release-table",
            label: "Release Table",
            loading: isReleasingTable,
            onClick: () => {
              setReleaseOrder(selectedOrder);
              setIsReleaseModalOpen(true);
            },
            className: "border border-primary-border bg-primary hover:bg-primary-hover text-primary-foreground",
          },
        ]}
      />

      <ShiftOrderSidebar
        order={selectedOrder}
        open={isShiftSidebarOpen}
        onClose={() => setIsShiftSidebarOpen(false)}
        onOrderUpdated={(updatedSource) => {
          if (updatedSource) {
            setSelectedOrder((prev) => ({ ...(prev || {}), ...updatedSource }));
          }
          fetchOrders({ silent: true });
        }}
      />

      <SplitPrintBillModal
        isOpen={isSplitPrintModalOpen}
        onClose={() => setIsSplitPrintModalOpen(false)}
        order={selectedOrder}
        onConfirmSlips={handleConfirmSplitPrintSlips}
      />

      <PrintPreviewModal
        isOpen={isPrintModalOpen}
        onClose={() => {
          setIsPrintModalOpen(false);
          setIsPrePaymentPrint(false);
          setPrintBillSlips(null);
          if (printType === "customer" && pendingReleaseAfterPrint) {
            setPendingReleaseAfterPrint(false);
            setIsReleaseModalOpen(true);
            return;
          }
          setPendingReleaseAfterPrint(false);
        }}
        printType={printType}
        isPrePaymentBill={isPrePaymentPrint}
        hidePaymentSection={isPrePaymentPrint}
        slips={printType === "customer" ? printBillSlips : null}
        order={selectedOrder}
        kotItems={selectedOrder?.items || []}
        restaurantDetails={{
          name: selectedOrder?.restaurantName || "TASTY BITES",
        }}
        guestCount={selectedOrder?.guestCount}
        specialNote={selectedOrder?.specialNote}
        serverName={getPlacerName(selectedOrder || {})}
      />

      {isReleaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl w-full max-w-md shadow-2xl">
            <div className="p-5 border-b border-border">
              <h2 className="text-lg font-bold text-foreground">Release Table?</h2>
              <p className="text-sm font-semibold text-muted-foreground mt-1">
                Payment is complete
                {releaseTableLabel ? ` for ${releaseTableLabel}` : ""}.
                Do you want to release this table now, or stay on this order?
              </p>
            </div>
            <div className="p-5 flex gap-3">
              <Button
                variant="outline"
                disabled={isReleasingTable}
                onClick={() => handleReleaseTable(false)}
                className="flex-1 h-12 rounded-xl font-bold border-border text-foreground shadow-none"
              >
                Stay on Order
              </Button>
              <Button
                disabled={isReleasingTable}
                onClick={() => handleReleaseTable(true)}
                className="flex-1 h-12 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold shadow-none"
              >
                {isReleasingTable ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  "Yes, Release"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {isWaiveModalOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl w-full max-w-md shadow-2xl">
            <div className="p-5 border-b border-border">
              <h2 className="text-lg font-bold text-foreground">
                {waiveStep === "PASSWORD"
                  ? "Enter Waive Off Password"
                  : "Waive Off Bill?"}
              </h2>
              <p className="text-sm font-semibold text-muted-foreground mt-1">
                Order #{selectedOrder.orderNumber}
                {selectedOrder.tableNo ? ` · ${selectedOrder.tableNo}` : ""}.{" "}
                {waiveStep === "PASSWORD"
                  ? "Enter the admin waive off password to complete this action."
                  : "Enter a reason to waive this unpaid bill."}
              </p>
            </div>

            {waiveStep === "REASON" ? (
              <>
                <div className="p-5 space-y-3">
                  <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Reason <span className="text-destructive">*</span>
                  </label>
                  <textarea
                    value={waiveReason}
                    onChange={(e) => setWaiveReason(e.target.value)}
                    rows={4}
                    placeholder="e.g. Customer refused to pay after food was served"
                    className="w-full rounded-xl border border-border px-3 py-2.5 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
                    disabled={isWaiving}
                  />
                </div>
                <div className="p-5 pt-0 flex gap-3">
                  <Button
                    variant="outline"
                    disabled={isWaiving}
                    onClick={() => {
                      setIsWaiveModalOpen(false);
                      setWaiveStep("REASON");
                      setWaiveReason("");
                      setWaivePassword("");
                      setWaiveError("");
                    }}
                    className="flex-1 h-12 rounded-xl font-bold border-border text-foreground shadow-none"
                  >
                    Cancel
                  </Button>
                  <Button
                    disabled={!waiveReason.trim()}
                    onClick={() => {
                      setWaiveError("");
                      setWaiveStep("PASSWORD");
                    }}
                    className="flex-1 h-12 rounded-xl bg-secondary-hover hover:bg-secondary text-white font-bold shadow-none disabled:opacity-50"
                  >
                    Continue
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="p-5 space-y-3">
                  <div className="rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-bold text-foreground">Reason:</span>{" "}
                    {waiveReason}
                  </div>
                  <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Waive Off Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showWaivePassword ? "text" : "password"}
                      value={waivePassword}
                      onChange={(e) => {
                        setWaivePassword(e.target.value);
                        if (waiveError) setWaiveError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && waivePassword.trim() && !isWaiving) {
                          handleWaiveBill();
                        }
                      }}
                      placeholder="Enter password from Admin"
                      autoFocus
                      className="w-full h-11 rounded-xl border border-border px-3 pr-11 text-sm font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-slate-400"
                      disabled={isWaiving}
                    />
                    <button
                      type="button"
                      onClick={() => setShowWaivePassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                      style={{ border: "none", background: "transparent" }}
                      aria-label={showWaivePassword ? "Hide password" : "Show password"}
                    >
                      {showWaivePassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {waiveError && (
                    <p className="text-xs font-bold text-red-500">
                      {waiveError}
                    </p>
                  )}
                </div>
                <div className="p-5 pt-0 flex gap-3">
                  <Button
                    variant="outline"
                    disabled={isWaiving}
                    onClick={() => {
                      setWaiveError("");
                      setWaiveStep("REASON");
                    }}
                    className="flex-1 h-12 rounded-xl font-bold border-border text-foreground shadow-none"
                  >
                    Back
                  </Button>
                  <Button
                    disabled={isWaiving || !waivePassword.trim()}
                    onClick={handleWaiveBill}
                    className="flex-1 h-12 rounded-xl bg-destructive hover:bg-destructive-hover text-white font-bold shadow-none disabled:opacity-50"
                  >
                    {isWaiving ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      "Confirm Waive"
                    )}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
