"use client";

import React, { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search, Clock, ChevronRight, X,
  Receipt, ShoppingBag, Loader2, ArrowLeft, RefreshCw,
  DollarSign, Wallet, CreditCard, Banknote, Gift, User, Users, UtensilsCrossed, Printer, Pencil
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
import {
  getOrderLocationLabel,
  getOrderTypeLabel,
  getOrderTypeBadgeClass,
  getOrderPartyLabel,
  shouldShowTable,
} from "@/utils/orderDisplay";
import {
  getReceiptModifierLines,
  getItemBaseTotal,
  getItemChoiceTotal,
  getItemTaxTotal,
  getItemGrandTotal,
  formatReceiptModifierPriceSuffix,
} from "@/utils/productChoices";
import { isOfferItem } from "@/utils/offerDetails";
import { resolveTenders } from "@/lib/eod/eodHelpers";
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

function isOrderPaid(order) {
  return order?.paymentStatus === "PAID" || order?.status === "PAID";
}

function getPaymentType(order) {
  if (String(order?.status || "").toUpperCase() === "WAIVED") {
    return {
      label: "Waived",
      Icon: Wallet,
      className: "bg-slate-50 text-slate-700 border-slate-200",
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
      className: "bg-sky-50 text-sky-700 border-sky-200",
    };
  }

  // Case F: Card Only
  if (hasCard) {
    return {
      label: cardBrand ? `Card · ${cardBrand}` : "Card",
      Icon: CreditCard,
      className: "bg-sky-50 text-sky-700 border-sky-200",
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
    className: "bg-zinc-100 text-zinc-700 border-zinc-200",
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
        <div className="flex h-[calc(100vh-60px)] w-full items-center justify-center bg-zinc-50">
          <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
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
  const [waiveReason, setWaiveReason] = useState("");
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
    const totalOrders = valid.length;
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
      if (cash > 0) {
        totals.cash += cash;
        counts.cash += 1;
      }
      if (card > 0) {
        totals.card += card;
        counts.card += 1;
      }
      if (giftCard > 0) {
        totals.gift += giftCard;
        counts.gift += 1;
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
        iconColor: "text-sky-600",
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
      case "CANCELLED": return "bg-red-100 text-red-700";
      case "WAIVED": return "bg-slate-100 text-slate-700";
      case "PAID": return "bg-blue-100 text-blue-700";
      case "COMPLETED": return "bg-emerald-100 text-emerald-700";
      default: return "bg-zinc-100 text-zinc-700";
    }
  };

  const getPaymentColor = (paymentStatus) => {
    switch (paymentStatus?.toUpperCase()) {
      case "PAID": return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "PARTIAL": return "bg-amber-100 text-amber-800 border-amber-200";
      case "REFUNDED": return "bg-red-100 text-red-800 border-red-200";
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
    if (source === "WALK_IN") return "bg-orange-500";
    if (source === "STAFF") return "bg-indigo-500";
    if (source === "ONLINE") return "bg-sky-500";
    if (order?.tableSession || order?.tableNo) return "bg-emerald-500";
    return "bg-orange-400";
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
      const rankA = STATUS_RANK[a.status?.toUpperCase()] ?? 9;
      const rankB = STATUS_RANK[b.status?.toUpperCase()] ?? 9;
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
    setWaiveReason("");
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
    setWaiveReason("");
    setIsWaiveModalOpen(true);
  };

  const handleWaiveBill = async () => {
    if (!selectedOrder?._id) return;
    const reason = waiveReason.trim();
    if (!reason) {
      toast.error("Please enter a reason for waiving this bill.");
      return;
    }

    try {
      setIsWaiving(true);
      const res = await fetch("/api/orders/employee", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: selectedOrder._id,
          action: "waive",
          reason,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.message || "Failed to waive bill.");
        return;
      }

      const updated = json.data;
      setSelectedOrder((prev) => ({ ...(prev || {}), ...updated }));
      setIsWaiveModalOpen(false);
      setWaiveReason("");
      toast.success(
        updated?.sessionReleased
          ? "Bill waived and table released."
          : "Bill waived successfully."
      );
      await fetchOrders({ silent: true });
    } catch (err) {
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

  const canWaive =
    selectedOrder &&
    !isOnlineOrder &&
    !isOrderPaid(selectedOrder) &&
    ["PENDING", "CONFIRMED"].includes(orderStatusUpper);
  const showPayNow = canWaive || canPayOnline;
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
    <div className="h-full min-h-0 flex overflow-hidden bg-zinc-50 font-sans">

      {/* MAIN LIST AREA */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">

        {/* HEADER & FILTERS */}
        <div className="bg-white px-4 py-3 border-b border-zinc-200 shrink-0 z-10 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <SalesNavMenuButton className="h-10 w-10" />
              <Button variant="ghost" onClick={() => router.push("/floor")} className="h-10 px-2 border bg-red-500 hover:bg-red-600 text-white shrink-0">
                <ArrowLeft className="w-4 h-4 mr-1" /> Floor
              </Button>
              <h1 className="text-xl font-bold text-zinc-900 leading-none truncate py-1">
                {isViewingToday
                  ? "Today's Orders"
                  : selectedDate === yesterdayStr
                    ? "Yesterday's Orders"
                    : `Orders · ${selectedDate}`}
              </h1>
            </div>

            <div className="flex flex-wrap gap-2 items-center shrink-0">
              <div className="flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setSelectedDate(todayStr);
                  }}
                  className={`h-8 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                    isViewingToday
                      ? "bg-orange-500 text-white"
                      : "text-zinc-600 hover:bg-zinc-200/70"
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
                      ? "bg-orange-500 text-white"
                      : "text-zinc-600 hover:bg-zinc-200/70"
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
                  className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs font-bold text-zinc-800 focus:outline-none focus:ring-1 focus:ring-orange-500"
                />
              </div>
              <Button
                variant="outline"
                className="h-10 rounded-xl border-zinc-200 px-4"
                onClick={() => fetchOrders({ silent: true })}
                disabled={refreshing || loading}
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""} sm:mr-2`} />
                <span className="hidden sm:inline">Refresh</span>
              </Button>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
                <Input
                  placeholder="Search ID, name, table..."
                  className="pl-9 w-40 md:w-56 bg-zinc-50 border border-orange-500 font-semibold rounded-xl h-10 text-sm focus-visible:ring-1 focus-visible:ring-orange-500"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto no-scrollbar">
            <div className="grid grid-cols-7 gap-2 min-w-[820px] h-20">
              {stats.map((stat) => (
                <div key={stat.label} className="flex items-center gap-2.5 rounded-xl border border-zinc-500 bg-zinc-50 px-3 py-2.5 min-w-0">
                  <div className="p-2 bg-orange-500 text-white rounded-lg shrink-0">
                    <stat.icon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-zinc-900 uppercase tracking-wide truncate">{stat.short}</p>
                    <p className="text-lg font-bold text-zinc-900 leading-tight tabular-nums truncate">{loading ? "—" : stat.value}</p>
                  </div>
                </div>
              ))}
              {paymentStats.map((stat) => (
                <div key={stat.key} className="flex items-center gap-2.5 rounded-xl border border-zinc-500 bg-zinc-50 px-3 py-2.5 min-w-0">
                  <div className={`p-2 rounded-lg shrink-0 bg-orange-500 text-white ${stat.iconColor}`}>
                    <stat.icon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-zinc-900 uppercase tracking-wide truncate">
                      {stat.label}
                      {!loading && <span className="normal-case tracking-normal text-zinc-900"> · {stat.count}</span>}
                    </p>
                    <p className="text-lg font-bold text-zinc-900 leading-tight tabular-nums truncate">{loading ? "—" : stat.value}</p>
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
                    ? "bg-zinc-900 text-white shadow-sm"
                    : "bg-zinc-200 text-zinc-900 border hover:bg-zinc-300"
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
                <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-2xl border border-zinc-200 border-dashed">
                <ShoppingBag className="w-12 h-12 text-zinc-300 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-zinc-900">
                  {isViewingToday
                    ? "No orders found today"
                    : `No orders found for ${selectedDate}`}
                </h3>
                <p className="text-zinc-500 text-sm mt-1">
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
                return (
                  <div
                    key={order._id}
                    onClick={() => setSelectedOrder(order)}
                    className={`bg-white p-4 rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 group ${selectedOrder?._id === order._id
                        ? "border-orange-500 ring-1 ring-orange-500 shadow-md"
                        : "border-zinc-200 hover:border-orange-300 hover:shadow-sm"
                      }`}
                  >
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 rounded-xl text-white flex items-center justify-center shrink-0 ${getTypeIconBg(order)}`}>
                        {getTypeIcon(order)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-zinc-900">Order #{order.orderNumber}</span>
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
                            <span className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-orange-300 bg-orange-50 text-[12px] font-bold uppercase tracking-wider text-orange-700">
                              <Gift className="w-3 h-3" />
                              Offer
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap mt-0.5">
                          <span className="font-bold text-zinc-600">{locationLabel}</span>
                          {partyLabel && (
                            <>
                              <span className="w-1 h-1 rounded-full bg-zinc-300"></span>
                              <span className="font-semibold text-zinc-500">{partyLabel}</span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs font-semibold text-zinc-500 mt-1 uppercase tracking-wider flex-wrap">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />{" "}
                            {formatTimeInRestaurantTz(order.createdAt)}
                          </span>
                          {placerName && <span className="normal-case tracking-normal">{placerName}</span>}
                          <span>{order.items?.length || 0} Items</span>
                          {tip > 0 && <span className="text-orange-600 normal-case tracking-normal">Tip ${tip.toFixed(2)}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 sm:gap-4 justify-between sm:justify-end border-t sm:border-none pt-3 sm:pt-0 border-zinc-100 mt-2 sm:mt-0">
                      <div className="text-right">
                        <div className="font-bold text-lg text-zinc-900">${getOrderGrandTotal(order).toFixed(2)}</div>
                      </div>
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${paymentType.className}`}>
                        <PaymentIcon className="w-3.5 h-3.5 shrink-0" />
                        {paymentType.label}
                      </span>
                      <Badge className={`${getStatusColor(order.status)} px-3 py-1 text-[11px] font-bold uppercase tracking-wider border-none shadow-none`}>
                        {order.status}
                      </Badge>
                      <ChevronRight className="w-5 h-5 text-zinc-300 group-hover:text-orange-500 transition-colors hidden sm:block" />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {selectedOrder && (
        <div
          className="fixed top-16 bottom-0 left-0 right-0 bg-black/20 z-20"
          onClick={closePanel}
          aria-hidden="true"
        />
      )}

      <div
        className={`fixed top-16 bottom-0 right-0 w-[400px] xl:w-[450px] bg-white border-l border-zinc-200 shadow-2xl transition-transform duration-300 z-30 flex flex-col ${selectedOrder ? "translate-x-0" : "translate-x-full"
          }`}
        onClick={(e) => e.stopPropagation()}
      >
        {selectedOrder && (
          <>
            <div className="p-5 border-b border-zinc-100 flex justify-between items-start bg-zinc-50 shrink-0 gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <h2 className="text-xl font-bold text-zinc-900">Order #{selectedOrder.orderNumber}</h2>
                  {selectedOrder.isPriorDay && (
                    <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300 text-[10px] uppercase font-bold px-2 py-0.5">
                      Previous Day
                    </Badge>
                  )}
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${getOrderTypeBadgeClass(selectedOrder)}`}
                  >
                    {getOrderTypeLabel(selectedOrder)}
                  </span>
                  <Badge className={`${getStatusColor(selectedOrder.status)} text-[10px] uppercase font-bold px-2 py-0.5 border-none shadow-none`}>
                    {selectedOrder.status}
                  </Badge>
                </div>
                <p className="text-sm font-semibold text-zinc-800">
                  {getOrderLocationLabel(selectedOrder)}
                  {getOrderPartyLabel(selectedOrder) &&
                    ` · ${getOrderPartyLabel(selectedOrder)}`}
                </p>
                {getPlacerName(selectedOrder) && (
                  <p className="text-xs font-bold text-zinc-900 mt-1">
                    By {getPlacerName(selectedOrder)}
                    {selectedOrder.processedByRole ? ` (${selectedOrder.processedByRole})` : ""}
                  </p>
                )}
              </div>
              <Button variant="ghost" size="icon" className="rounded-md border border-zinc-500 bg-red-500 text-white hover:bg-red-500 hover:text-white shrink-0" onClick={closePanel}>
                <X className="w-5 h-5" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-8">
              <div>
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">Order Info</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between gap-3 font-medium">
                    <span className="text-zinc-500 shrink-0">Order Type</span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${getOrderTypeBadgeClass(selectedOrder)}`}
                    >
                      {getOrderTypeLabel(selectedOrder)}
                    </span>
                  </div>
                  {shouldShowTable(selectedOrder) && (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-zinc-500">Table</span>
                      <span className="text-zinc-900 font-bold">{selectedOrder.tableNo}</span>
                    </div>
                  )}
                  {(selectedOrder.partyName || selectedOrder.guestName) && (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-zinc-500 shrink-0">
                        {selectedOrder.source === "STAFF" ? "Staff Member" : "Party"}
                      </span>
                      <span className="text-zinc-900 font-bold text-right">
                        {selectedOrder.partyName || selectedOrder.guestName}
                      </span>
                    </div>
                  )}
                  {isOnlineOrder && selectedOrder.contactNumber ? (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-zinc-500 shrink-0">Phone</span>
                      <span className="text-zinc-900 font-bold tabular-nums text-right">
                        {selectedOrder.guestCountryCode
                          ? `${selectedOrder.guestCountryCode} `
                          : ""}
                        {selectedOrder.contactNumber}
                      </span>
                    </div>
                  ) : null}
                  {isOnlineOrder && selectedOrder.guestEmail ? (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-zinc-500 shrink-0">Email</span>
                      <span className="text-zinc-900 font-bold text-right break-all">
                        {selectedOrder.guestEmail}
                      </span>
                    </div>
                  ) : null}
                  {isOnlineOrder && onlinePickup ? (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-zinc-500 shrink-0">Pickup</span>
                      <span className="text-sky-700 font-bold text-right">
                        {onlinePickup.label}
                        {onlinePickup.date ? ` · ${onlinePickup.date}` : ""}
                      </span>
                    </div>
                  ) : null}
                  {selectedOrder.source === "STAFF" && selectedOrder.staffOrderReason && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
                      <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider block mb-1">
                        Reason
                      </span>
                      <p className="text-sm font-semibold text-indigo-900 whitespace-pre-wrap">
                        {selectedOrder.staffOrderReason}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="h-px bg-zinc-200"></div>

              <div>
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">Payment</h3>
                <div className="space-y-3 text-sm">
                  <div className={`rounded-xl border-2 px-4 py-3 flex justify-between items-center ${orderStatusUpper === "WAIVED"
                      ? "bg-slate-100 text-slate-800 border-slate-200"
                      : getPaymentColor(selectedOrder.paymentStatus)
                    }`}>
                    <span className="text-sm font-bold uppercase tracking-wide">Status</span>
                    <span className="text-md font-black uppercase tracking-tight">
                      {orderStatusUpper === "WAIVED"
                        ? "WAIVED"
                        : selectedOrder.paymentStatus || "UNPAID"}
                    </span>
                  </div>
                  {orderStatusUpper === "WAIVED" && selectedOrder.waiveReason && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Waive Reason
                      </span>
                      <p className="text-sm font-semibold text-slate-800 whitespace-pre-wrap">
                        {selectedOrder.waiveReason}
                      </p>
                    </div>
                  )}
                  {selectedOrder.paymentMethod && (
                    <div className="flex justify-between text-zinc-500 font-medium">
                      <span>Method</span>
                      <span className="text-zinc-800">{selectedOrder.paymentMethod}</span>
                    </div>
                  )}
                  {Array.isArray(selectedOrder.paymentSplits) &&
                    selectedOrder.paymentSplits.length > 0 && (
                      <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-2.5 space-y-1.5">
                        <span className="text-[11px] font-bold text-violet-700 uppercase tracking-wider">
                          Payment Splits
                        </span>
                        {selectedOrder.paymentSplits.map((split, idx) => (
                          <div
                            key={`${split.name}-${idx}`}
                            className="flex justify-between text-sm font-semibold text-zinc-800"
                          >
                            <span className="truncate pr-2">
                              {split.name}
                              <span className="text-zinc-500 font-medium">
                                {" "}
                                ·{" "}
                                {split.cardType
                                  ? `Card - ${split.cardType}`
                                  : split.method}
                              </span>
                            </span>
                            <span className="shrink-0">
                              ${(Number(split.amount) || 0).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  <div className="flex justify-between text-zinc-500 font-medium">
                    <span>Tip</span>
                    <span className="text-zinc-800">${Number(selectedOrder.tipAmount || 0).toFixed(2)}</span>
                  </div>
                </div>
              </div>

              <div className="h-px bg-zinc-500"></div>

              <div>
                <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider mb-4">Order Items</h3>
                <div className="space-y-4">
                  {selectedOrder.items?.map((item, idx) => {
                    // Includes prep style, product choices, nested addon qtys (e.g. Hot Sauce ×3), extras, offers
                    const modifierLines = getReceiptModifierLines(item, {
                      includeSubOptions: true,
                    });
                    const baseTotal = getItemBaseTotal(item);
                    const choiceTotal = getItemChoiceTotal(item);
                    const taxTotal = getItemTaxTotal(item);
                    const grandTotal = getItemGrandTotal(item);
                    return (
                      <div key={idx} className="flex justify-between items-start gap-3">
                        <div className="flex gap-3 min-w-0">
                          <span className="text-base font-black text-zinc-900 shrink-0">
                            {item.qty}x
                          </span>
                          <div className="min-w-0">
                            <span className="text-base font-bold text-zinc-900 block">
                              {item.productCode ? `${item.productCode} ` : ""}
                              {item.name}
                            </span>
                            {item.size && item.size !== "Standard" ? (
                              <span className="text-sm mt-1 text-zinc-900 font-semibold block">
                                Variant: {item.size}
                              </span>
                            ) : null}
                            {modifierLines.map((line, lineIdx) => {
                              const priceSuffix =
                                formatReceiptModifierPriceSuffix(line);
                              return (
                                <span
                                  key={`${line.kind}-${lineIdx}`}
                                  className={`text-sm mt-1 font-semibold block ${line.kind === "choice-sub-option"
                                      ? "pl-6 text-sky-700"
                                      : line.kind === "addon-choice-item" ||
                                      line.kind === "choice-item" ||
                                      line.kind === "custom-data-item"
                                      ? "pl-3 text-sky-800"
                                      : line.kind === "custom-data"
                                        ? "text-violet-900"
                                        : line.kind === "addon-choice" ||
                                          line.kind === "choice"
                                          ? "text-sky-900"
                                          : line.kind === "custom-extra"
                                            ? "text-zinc-900"
                                            : "text-zinc-900 italic"
                                    }`}
                                >
                                  {line.text}
                                  {priceSuffix ? (
                                    <span className="text-zinc-600 font-bold">
                                      {priceSuffix}
                                    </span>
                                  ) : null}
                                </span>
                              );
                            })}
                            {item.notes ? (
                              <span className="text-sm mt-1 text-amber-800 font-semibold italic block">
                                Remark: {item.notes}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="shrink-0 text-right text-sm tabular-nums space-y-0.5 min-w-[7.5rem]">
                          <div className="flex justify-between gap-3 text-zinc-500 font-semibold">
                            <span>Base</span>
                            <span className="text-zinc-900">
                              ${baseTotal.toFixed(2)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3 text-zinc-500 font-semibold">
                            <span>Tax</span>
                            <span className="text-zinc-900">
                              ${taxTotal.toFixed(2)}
                            </span>
                          </div>
                          {choiceTotal > 0 ? (
                            <div className="flex justify-between gap-3 text-orange-600 font-semibold">
                              <span>Choices</span>
                              <span>+${choiceTotal.toFixed(2)}</span>
                            </div>
                          ) : null}
                          <div className="flex justify-between gap-3 border-t border-zinc-200 pt-0.5 text-base font-bold text-zinc-900">
                            <span>Total</span>
                            <span>${grandTotal.toFixed(2)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {selectedOrder.specialNote && (
                <>
                  <div className="h-px bg-zinc-100"></div>
                  <div>
                    <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Note</h3>
                    <p className="text-sm text-zinc-600">
                      {isOnlineOrder && onlinePickup
                        ? onlinePickup.note || "—"
                        : selectedOrder.specialNote}
                    </p>
                  </div>
                </>
              )}

              <div className="h-px bg-zinc-100"></div>

              {(() => {
                const discountPct =
                  selectedOrder.discountPercent != null
                    ? Number(selectedOrder.discountPercent)
                    : selectedOrder.subTotal > 0 && selectedOrder.discountTotal > 0
                      ? Math.round(
                        (selectedOrder.discountTotal / selectedOrder.subTotal) *
                        1000,
                      ) / 10
                      : null;
                const discountLabel =
                  discountPct != null && discountPct > 0
                    ? `Discount (${discountPct}%)`
                    : Number(selectedOrder.discountTotal) > 0
                      ? `Discount ($${Number(selectedOrder.discountTotal).toFixed(2)})`
                      : "Discount";

                const totalHstRate = (() => {
                  const breakdownRatesSum = (
                    selectedOrder.taxBreakdown || []
                  ).reduce((sum, t) => sum + (Number(t.rate) || 0), 0);
                  if (breakdownRatesSum > 0)
                    return Math.round(breakdownRatesSum * 10) / 10;
                  const taxableBase = Math.max(
                    0,
                    (selectedOrder.subTotal || 0) -
                    (selectedOrder.discountTotal || 0),
                  );
                  if (taxableBase > 0 && (selectedOrder.taxTotal || 0) > 0) {
                    return (
                      Math.round(
                        ((selectedOrder.taxTotal || 0) / taxableBase) * 1000,
                      ) / 10
                    );
                  }
                  return null;
                })();
                const hstLabel =
                  totalHstRate != null && totalHstRate > 0
                    ? `HST (${totalHstRate}%)`
                    : "HST";

                return (
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between text-zinc-500 font-medium">
                      <span className="text-zinc-800">Subtotal</span>
                      <span className="text-zinc-900">
                        ${(selectedOrder.subTotal || 0).toFixed(2)}
                      </span>
                    </div>
                    {Number(selectedOrder.discountTotal || 0) > 0 && (
                      <>
                        <div className="flex justify-between text-zinc-500 font-medium">
                          <span className="text-emerald-700">
                            {discountLabel}
                          </span>
                          <span className="text-emerald-700">
                            -${Number(selectedOrder.discountTotal).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between text-zinc-500 font-medium">
                          <span className="text-zinc-800">Net Subtotal</span>
                          <span className="text-zinc-900">
                            $
                            {Math.max(
                              0,
                              (selectedOrder.subTotal || 0) -
                              (selectedOrder.discountTotal || 0),
                            ).toFixed(2)}
                          </span>
                        </div>
                      </>
                    )}
                    {(Number(selectedOrder.taxTotal || 0) > 0 ||
                      (Number(selectedOrder.discountTotal || 0) > 0 &&
                        totalHstRate > 0)) && (
                        <div className="flex justify-between text-zinc-500 font-medium">
                          <span className="text-zinc-800">{hstLabel}</span>
                          <span className="text-zinc-900">
                            ${(selectedOrder.taxTotal || 0).toFixed(2)}
                          </span>
                        </div>
                      )}
                    {Number(selectedOrder.serviceChargeTotal || 0) > 0 && (
                      <div className="flex justify-between text-zinc-500 font-medium">
                        <span className="text-zinc-800">
                          {selectedOrder.serviceChargeName || "Service Charge"}
                        </span>
                        <span className="text-zinc-900">
                          ${Number(selectedOrder.serviceChargeTotal).toFixed(2)}
                        </span>
                      </div>
                    )}
                    {Number(selectedOrder.tipAmount || 0) > 0 && (
                      <>
                        <div className="flex justify-between text-zinc-500 font-medium">
                          <span className="text-zinc-800">Order Total</span>
                          <span className="text-zinc-900">
                            ${Number(selectedOrder.totalAmount || 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between text-zinc-500 font-medium">
                          <span className="text-zinc-800">
                            Tip
                            {selectedOrder.tipMethod
                              ? ` (${selectedOrder.tipMethod})`
                              : ""}
                          </span>
                          <span className="text-zinc-900">
                            ${Number(selectedOrder.tipAmount || 0).toFixed(2)}
                          </span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-lg font-bold text-zinc-900 pt-2 border-t border-zinc-200 mt-2">
                      <span className="text-zinc-800">Total</span>
                      <span>
                        ${getOrderGrandTotal(selectedOrder).toFixed(2)}
                      </span>
                    </div>
                    {selectedOrder.paymentMethod && (
                      <div className="flex justify-between text-xs text-zinc-500 pt-1 border-t border-zinc-100">
                        <span>Payment Method</span>
                        <span className="font-medium text-zinc-700">
                          {selectedOrder.paymentMethod}
                        </span>
                      </div>
                    )}
                    {Array.isArray(selectedOrder.paymentSplits) &&
                      selectedOrder.paymentSplits.length > 0 && (
                        <div className="pt-2 space-y-1 border-t border-zinc-100">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">
                            Payment Splits
                          </p>
                          {selectedOrder.paymentSplits.map((split, idx) => (
                            <div
                              key={`tot-split-${idx}`}
                              className="flex justify-between text-xs text-zinc-700"
                            >
                              <span>
                                {split.name}
                                {split.method
                                  ? ` · ${split.cardType
                                    ? `Card - ${split.cardType}`
                                    : split.method
                                  }`
                                  : ""}
                              </span>
                              <span className="font-semibold">
                                ${(Number(split.amount) || 0).toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                  </div>
                );
              })()}

            </div>

            <div className="p-4 border-t border-zinc-400 shrink-0 bg-white space-y-2">
              {canApproveOnline && (
                <Button
                  onClick={handleApproveOnline}
                  disabled={isApprovingOnline}
                  className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-none"
                >
                  {isApprovingOnline ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    "Approve Online Order"
                  )}
                </Button>
              )}
              {canSendOnlineKot && (
                <Button
                  onClick={handleSendOnlineKot}
                  disabled={isSendingOnlineKot}
                  className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-none"
                >
                  {isSendingOnlineKot ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    "Create Kitchen / KOT"
                  )}
                </Button>
              )}
              {canMarkOnlineReady && (
                <Button
                  onClick={handleMarkOnlineReady}
                  disabled={isMarkingOnlineReady}
                  className="w-full h-12 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl shadow-none"
                >
                  {isMarkingOnlineReady ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    "Mark Ready for Pickup"
                  )}
                </Button>
              )}
              {canReprintOnlineKot && (
                <Button
                  onClick={() => {
                    setPrintType("kot");
                    setIsPrePaymentPrint(false);
                    setPendingReleaseAfterPrint(false);
                    setIsPrintModalOpen(true);
                  }}
                  variant="outline"
                  className="w-full h-11 rounded-xl border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 font-bold shadow-none"
                >
                  Reprint KOT
                </Button>
              )}
              {canEditOrders && selectedOrder?._id && (
                <Button
                  type="button"
                  onClick={() =>
                    router.push(
                      `/sales/edit-order/${selectedOrder._id}?returnTo=${encodeURIComponent("/sales/today")}`,
                    )
                  }
                  className="w-full h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-bold shadow-none gap-2"
                >
                  <Pencil className="w-4 h-4" />
                  Edit Order
                </Button>
              )}
              {showPayNow && (
                <Button
                  onClick={openPaymentModal}
                  className="w-full h-12 bg-red-600 hover:bg-red-700 text-white font-bold rounded shadow-none"
                >
                  {canPayOnline ? "Pay / Print Bill" : "Pay Now"}
                </Button>
              )}
              {canPrintPrePaymentBill && (
                <Button
                  type="button"
                  onClick={handlePrintBill}
                  className="w-full h-11 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl shadow-none gap-2"
                >
                  <Printer className="w-4 h-4" />
                  Print Bill
                </Button>
              )}
              {canWaive && (
                <Button
                  onClick={openWaiveModal}
                  variant="outline"
                  className="w-full h-11 rounded border-slate-400 bg-slate-700 text-white hover:bg-slate-800 hover:text-white font-bold shadow-none"
                >
                  Waive Off
                </Button>
              )}
              {canReleaseTable && (
                <Button
                  onClick={() => {
                    setReleaseOrder(selectedOrder);
                    setIsReleaseModalOpen(true);
                  }}
                  disabled={isReleasingTable}
                  className="w-full h-11 rounded bg-orange-500 hover:bg-orange-600 text-white font-bold shadow-none"
                >
                  {isReleasingTable ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    "Release Table"
                  )}
                </Button>
              )}
              <Button
                variant="outline"
                className="w-full h-11 rounded border-zinc-500 bg-orange-500 text-white hover:bg-orange-600 hover:text-white font-bold"
                onClick={closePanel}
              >
                Close
              </Button>
            </div>
          </>
        )}
      </div>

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
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="p-5 border-b border-zinc-100">
              <h2 className="text-lg font-bold text-zinc-900">Release Table?</h2>
              <p className="text-sm font-semibold text-zinc-500 mt-1">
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
                className="flex-1 h-12 rounded-xl font-bold border-zinc-200 text-zinc-700 shadow-none"
              >
                Stay on Order
              </Button>
              <Button
                disabled={isReleasingTable}
                onClick={() => handleReleaseTable(true)}
                className="flex-1 h-12 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold shadow-none"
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
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="p-5 border-b border-zinc-100">
              <h2 className="text-lg font-bold text-zinc-900">Waive Off Bill?</h2>
              <p className="text-sm font-semibold text-zinc-500 mt-1">
                Order #{selectedOrder.orderNumber}
                {selectedOrder.tableNo ? ` · ${selectedOrder.tableNo}` : ""}. Enter a reason to waive this unpaid bill.
              </p>
            </div>
            <div className="p-5 space-y-3">
              <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider">
                Reason <span className="text-red-500">*</span>
              </label>
              <textarea
                value={waiveReason}
                onChange={(e) => setWaiveReason(e.target.value)}
                rows={4}
                placeholder="e.g. Customer refused to pay after food was served"
                className="w-full rounded-xl border border-zinc-300 px-3 py-2.5 text-sm font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
                disabled={isWaiving}
              />
            </div>
            <div className="p-5 pt-0 flex gap-3">
              <Button
                variant="outline"
                disabled={isWaiving}
                onClick={() => {
                  setIsWaiveModalOpen(false);
                  setWaiveReason("");
                }}
                className="flex-1 h-12 rounded-xl font-bold border-zinc-200 text-zinc-700 shadow-none"
              >
                Cancel
              </Button>
              <Button
                disabled={isWaiving || !waiveReason.trim()}
                onClick={handleWaiveBill}
                className="flex-1 h-12 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-bold shadow-none disabled:opacity-50"
              >
                {isWaiving ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  "Confirm Waive"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
