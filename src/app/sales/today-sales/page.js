"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { 
  TrendingUp, TrendingDown, Clock, DollarSign, ShoppingBag, 
  Receipt, Wallet, Search, ChevronDown, Calendar, ChevronLeft, ChevronRight, Loader2,
  RefreshCw, CreditCard, Banknote, Gift, User, Users, UtensilsCrossed, X, Eye, Printer,
  Wine, CheckCircle2, AlertTriangle, ArrowRight
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, 
  XAxis, YAxis, Tooltip, ResponsiveContainer
} from "recharts";
import { toast } from "sonner";
import { useSocket } from "@/components/providers/SocketProvider";
import {
  formatDateTimeInRestaurantTz,
  formatHourLabelInRestaurantTz,
  formatTimeInRestaurantTz,
  restaurantDateISO,
  restaurantMonthKey,
  restaurantWeekKey,
  todayRestaurantISO,
} from "@/lib/restaurantTime";
import PrintPreviewModal from "@/components/receipts/PrintPreviewModal";
import {
  getOrderLocationLabel,
  getOrderTypeLabel,
  getOrderTypeBadgeClass,
  getOrderPartyLabel,
  shouldShowTable,
} from "@/utils/orderDisplay";
import {
  getItemBaseTotal,
  getItemChoiceTotal,
  getItemTaxTotal,
  getItemGrandTotal,
  getReceiptModifierLines,
  formatReceiptModifierPriceSuffix,
} from "@/utils/productChoices";
import {
  formatMergedSeatLabel,
  formatSeatLabel,
} from "@/lib/orders/seatHelpers";
import {
  buildPaymentSplitReceiptSlips,
  buildTicketHistorySlips,
} from "@/utils/receiptSlips";

const BAR_CATEGORIES = [
  "BAR",
  "WINE",
  "BEER",
  "DRINKS",
  "DRINK",
  "BEVERAGES",
  "BEVERAGE",
  "COCKTAILS",
  "COCKTAIL",
  "LIQUOR",
  "SPIRITS",
  "ALCOHOL",
  "BAR & ALCOHOL",
  "BAR / ALCOHOL",
  "HARD LIQUOR",
];

function isBarOrderItem(it) {
  const pType = String(it?.productType || "").trim().toUpperCase();
  if (pType === "BAR") return true;
  const cat = String(it?.category || "").trim().toUpperCase();
  if (BAR_CATEGORIES.includes(cat)) return true;
  return (
    cat.includes("BAR") ||
    cat.includes("WINE") ||
    cat.includes("BEER") ||
    cat.includes("ALCOHOL") ||
    cat.includes("COCKTAIL") ||
    cat.includes("LIQUOR")
  );
}

const COLORS = ["#f97316", "#3b82f6", "#10b981", "#8b5cf6", "#ec4899"];

const STATUS_OPTIONS = [
  "All",
  "PAID",
  "PARTIAL",
  "UNPAID",
  "PENDING",
  "CONFIRMED",
  "WAIVED",
  "CANCELLED",
];

const STATUS_FILTER_STYLES = {
  All: {
    active: "bg-zinc-900 text-white border-zinc-900",
    idle: "bg-white text-zinc-700 border-zinc-300 hover:border-zinc-500 hover:bg-zinc-50",
  },
  PAID: {
    active: "bg-emerald-600 text-white border-emerald-600",
    idle: "bg-emerald-50 text-emerald-800 border-emerald-300 hover:border-emerald-500",
  },
  PARTIAL: {
    active: "bg-amber-500 text-white border-amber-500",
    idle: "bg-amber-50 text-amber-900 border-amber-300 hover:border-amber-500",
  },
  UNPAID: {
    active: "bg-rose-600 text-white border-rose-600",
    idle: "bg-rose-50 text-rose-800 border-rose-300 hover:border-rose-500",
  },
  PENDING: {
    active: "bg-orange-500 text-white border-orange-500",
    idle: "bg-orange-50 text-orange-900 border-orange-300 hover:border-orange-500",
  },
  CONFIRMED: {
    active: "bg-sky-600 text-white border-sky-600",
    idle: "bg-sky-50 text-sky-800 border-sky-300 hover:border-sky-500",
  },
  WAIVED: {
    active: "bg-slate-600 text-white border-slate-600",
    idle: "bg-slate-50 text-slate-800 border-slate-300 hover:border-slate-500",
  },
  CANCELLED: {
    active: "bg-red-600 text-white border-red-600",
    idle: "bg-red-50 text-red-800 border-red-300 hover:border-red-500",
  },
};

function getOrderGrandTotal(order) {
  return Number(order?.totalAmount || 0) + Number(order?.tipAmount || 0);
}

function isOrderPaid(order) {
  return order?.paymentStatus === "PAID" || order?.status === "PAID";
}

function getPaymentSplits(order) {
  return Array.isArray(order?.paymentSplits) ? order.paymentSplits : [];
}

function isSplitBillOrder(order) {
  const splits = getPaymentSplits(order);
  if (splits.length > 1) return true;
  return /^split\b/i.test(String(order?.paymentMethod || "").trim());
}

function formatSplitSeatHint(split) {
  if (!split) return null;
  if (Array.isArray(split.seatNumbers) && split.seatNumbers.length > 0) {
    return formatMergedSeatLabel(split.seatNumbers);
  }
  if (split.seatNumber !== undefined && split.seatNumber !== null) {
    return formatSeatLabel(split.seatNumber);
  }
  return null;
}

function formatSplitMethodLabel(split) {
  if (!split) return "—";
  if (split.cardType) return `Card - ${split.cardType}`;
  return split.method || "—";
}

function getPlacerName(order) {
  if (!order) return null;
  if (order.processedByName) return order.processedByName;
  const p = order.processedBy;
  if (p && typeof p === "object") {
    return p.name || [p.firstName, p.lastName].filter(Boolean).join(" ") || null;
  }
  return null;
}

function getPaymentType(order) {
  const status = String(order?.status || "").toUpperCase();
  const paymentStatus = String(order?.paymentStatus || "").toUpperCase();
  const splits = getPaymentSplits(order);

  if (status === "WAIVED" || paymentStatus === "WAIVED") {
    return {
      label: "Waived",
      Icon: Wallet,
      className: "bg-slate-50 text-slate-700 border-slate-200",
      isSplit: false,
      splitCount: 0,
    };
  }

  const rawMethod = String(order?.paymentMethod || "").trim();
  const lower = rawMethod.toLowerCase();
  const giftAmount = Number(order?.giftcardUsedAmount || 0);
  const usedGiftCard = giftAmount > 0 || Boolean(order?.giftcardCode);

  if (splits.length > 1 || /^split\b/i.test(lower)) {
    return {
      label: splits.length > 1 ? `Split · ${splits.length}` : "Split Bill",
      Icon: Users,
      className: "bg-violet-50 text-violet-800 border-violet-300",
      isSplit: true,
      splitCount: splits.length || 0,
    };
  }

  if (paymentStatus === "PARTIAL") {
    return {
      label: splits.length ? `Partial · ${splits.length}` : "Partial",
      Icon: Wallet,
      className: "bg-amber-50 text-amber-800 border-amber-300",
      isSplit: splits.length > 0,
      splitCount: splits.length,
    };
  }

  const isPaid = paymentStatus === "PAID" || status === "PAID";
  if ((!rawMethod || lower === "unpaid") && !usedGiftCard && !isPaid) {
    return {
      label: "Unpaid",
      Icon: Wallet,
      className: "bg-rose-50 text-rose-700 border-rose-200",
      isSplit: false,
      splitCount: 0,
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
      isSplit: false,
      splitCount: 0,
    };
  }

  // Case B: Split Gift + Card
  if (hasGift && hasCard) {
    const cardPart = cardBrand ? `Card (${cardBrand})` : "Card";
    return {
      label: `Gift + ${cardPart}`,
      Icon: Gift,
      className: "bg-violet-50 text-violet-700 border-violet-200",
      isSplit: false,
      splitCount: 0,
    };
  }

  // Case C: Split Gift + Cash
  if (hasGift && hasCash) {
    return {
      label: "Gift + Cash",
      Icon: Gift,
      className: "bg-violet-50 text-violet-700 border-violet-200",
      isSplit: false,
      splitCount: 0,
    };
  }

  // Case D: Gift Card Only
  if (hasGift) {
    return {
      label: "Gift Card",
      Icon: Gift,
      className: "bg-violet-50 text-violet-700 border-violet-200",
      isSplit: false,
      splitCount: 0,
    };
  }

  // Case E: Split Card + Cash
  if (hasCard && hasCash) {
    const cardPart = cardBrand ? `Card (${cardBrand})` : "Card";
    return {
      label: `${cardPart} + Cash`,
      Icon: CreditCard,
      className: "bg-sky-50 text-sky-700 border-sky-200",
      isSplit: false,
      splitCount: 0,
    };
  }

  // Case F: Card Only
  if (hasCard) {
    return {
      label: cardBrand ? `Card · ${cardBrand}` : "Card",
      Icon: CreditCard,
      className: "bg-sky-50 text-sky-700 border-sky-200",
      isSplit: false,
      splitCount: 0,
    };
  }

  // Case G: Cash Only
  if (hasCash) {
    return {
      label: "Cash",
      Icon: Banknote,
      className: "bg-emerald-50 text-emerald-700 border-emerald-200",
      isSplit: false,
      splitCount: 0,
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
    isSplit: false,
    splitCount: 0,
  };
}

const getStatusBadge = (status) => {
  switch (status?.toUpperCase()) {
    case "CONFIRMED":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "CANCELLED":
      return "bg-red-100 text-red-700 border-red-200";
    case "WAIVED":
      return "bg-slate-100 text-slate-700 border-slate-200";
    case "PENDING":
      return "bg-amber-100 text-amber-700 border-amber-200";
    case "PAID":
      return "bg-blue-100 text-blue-700 border-blue-200";
    case "PARTIAL":
      return "bg-amber-100 text-amber-800 border-amber-300";
    case "UNPAID":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "COMPLETED":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    default:
      return "bg-zinc-100 text-zinc-700 border-zinc-200";
  }
};

function getDisplayStatus(order) {
  const paymentStatus = String(order?.paymentStatus || "").toUpperCase();
  const status = String(order?.status || "").toUpperCase();
  if (status === "WAIVED") return "WAIVED";
  if (status === "CANCELLED") return "CANCELLED";
  if (paymentStatus === "PARTIAL") return "PARTIAL";
  if (paymentStatus === "PAID" || status === "PAID") return "PAID";
  if (paymentStatus === "UNPAID") return status || "UNPAID";
  return status || paymentStatus || "—";
}

const getPaymentColor = (paymentStatus) => {
  switch (paymentStatus?.toUpperCase()) {
    case "PAID":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "PARTIAL":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "REFUNDED":
      return "bg-red-100 text-red-800 border-red-200";
    default:
      return "bg-rose-100 text-rose-800 border-rose-200";
  }
};

export default function EmployeeSalesPage() {
  const { socket } = useSocket();
  const [dateRange, setDateRange] = useState("Today");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Sidebar Sheet State
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const selectedOrder = useMemo(() => {
    if (!selectedOrderId) return null;
    return orders.find((o) => String(o._id || o.id) === String(selectedOrderId)) || null;
  }, [orders, selectedOrderId]);

  // Print Preview Modal State
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printType, setPrintType] = useState("customer");
  const [ticketHistorySlips, setTicketHistorySlips] = useState(null);
  const [ticketHistoryLoading, setTicketHistoryLoading] = useState(false);

  const customerPrintSlips = useMemo(
    () => buildPaymentSplitReceiptSlips(selectedOrder),
    [selectedOrder],
  );

  const previewSlips = useMemo(() => {
    if (printType === "customer") return customerPrintSlips;
    if (printType === "kot" || printType === "bar") {
      return ticketHistorySlips && ticketHistorySlips.length > 0
        ? ticketHistorySlips
        : null;
    }
    return null;
  }, [printType, customerPrintSlips, ticketHistorySlips]);

  const fallbackKotItems = useMemo(() => {
    const items = selectedOrder?.items || [];
    if (printType === "bar") return items.filter(isBarOrderItem);
    if (printType === "kot") return items.filter((it) => !isBarOrderItem(it));
    return items;
  }, [selectedOrder, printType]);

  const openPrintPreview = useCallback(
    async (type) => {
      setPrintType(type);
      setTicketHistorySlips(null);

      if ((type === "kot" || type === "bar") && selectedOrder?._id) {
        setTicketHistoryLoading(true);
        try {
          const apiType = type === "bar" ? "BAR_RECEIPT" : "KOT";
          const res = await fetch(
            `/api/sales/print-jobs?orderId=${encodeURIComponent(
              String(selectedOrder._id),
            )}&printType=${apiType}&date=all&limit=50&stats=0`,
          );
          const json = await res.json();
          if (res.ok && json.success) {
            const slips = buildTicketHistorySlips(json.data || [], type);
            setTicketHistorySlips(slips.length ? slips : null);
          } else {
            setTicketHistorySlips(null);
          }
        } catch {
          setTicketHistorySlips(null);
        } finally {
          setTicketHistoryLoading(false);
        }
      }

      setIsPrintModalOpen(true);
    },
    [selectedOrder?._id],
  );

  const fetchOrders = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await fetch("/api/orders/employee");
      const data = await res.json();
      if (data.success) {
        setOrders(data.data || []);
      } else {
        toast.error(data.message || "Failed to fetch sales data.");
      }
    } catch {
      toast.error("Failed to fetch sales data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) {
        await fetchOrders();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchOrders]);

  // Socket live updates
  useEffect(() => {
    if (!socket) return;
    const onOrderOrPaymentChange = () => {
      fetchOrders(true);
    };
    socket.on("order:created", onOrderOrPaymentChange);
    socket.on("order:updated", onOrderOrPaymentChange);
    socket.on("payment:completed", onOrderOrPaymentChange);
    socket.on("table:released", onOrderOrPaymentChange);
    return () => {
      socket.off("order:created", onOrderOrPaymentChange);
      socket.off("order:updated", onOrderOrPaymentChange);
      socket.off("payment:completed", onOrderOrPaymentChange);
      socket.off("table:released", onOrderOrPaymentChange);
    };
  }, [socket, fetchOrders]);

  const closePanel = () => {
    setSelectedOrderId(null);
    setIsPrintModalOpen(false);
    setTicketHistorySlips(null);
  };

  // Date Range Filtering — restaurant wall clock (not browser/local IST)
  const dateFilteredOrders = useMemo(() => {
    if (!orders.length) return [];
    if (dateRange === "All") return orders;
    const now = new Date();
    const todayKey = todayRestaurantISO();
    const weekKey = restaurantWeekKey(now);
    const monthKey = restaurantMonthKey(now);
    return orders.filter((o) => {
      if (!o?.createdAt) return true;
      const created = new Date(o.createdAt);
      if (Number.isNaN(created.getTime())) return true;
      if (dateRange === "Today") {
        return restaurantDateISO(created) === todayKey;
      }
      if (dateRange === "This Week") {
        return restaurantWeekKey(created) === weekKey;
      }
      if (dateRange === "This Month") {
        return restaurantMonthKey(created) === monthKey;
      }
      return true;
    });
  }, [orders, dateRange]);

  // Calculations — only fully paid orders; exclude waived/cancelled
  const validOrders = useMemo(() => {
    return dateFilteredOrders.filter(
      (o) =>
        o.status !== "CANCELLED" &&
        o.status !== "WAIVED" &&
        (o.status === "PAID" || o.paymentStatus === "PAID")
    );
  }, [dateFilteredOrders]);

  const totalOrders = validOrders.length;
  const totalSales = validOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const avgOrderValue = totalOrders > 0 ? totalSales / totalOrders : 0;
  const tipsEarned = validOrders.reduce((sum, o) => sum + Number(o.tipAmount || 0), 0);

  const stats = [
    { label: "Total Sales", value: `$${totalSales.toFixed(2)}`, icon: DollarSign, trend: `${validOrders.length} orders`, isUp: true },
    { label: "Paid Orders", value: totalOrders.toString(), icon: ShoppingBag, trend: `${dateFilteredOrders.length} total`, isUp: true },
    { label: "Avg Order Value", value: `$${avgOrderValue.toFixed(2)}`, icon: Receipt, trend: "per ticket", isUp: true },
    { label: "Tips Earned", value: `$${tipsEarned.toFixed(2)}`, icon: Wallet, trend: "collected", isUp: true },
  ];

  // Dynamic Chart Data
  const chartSalesData = useMemo(() => {
    if (!validOrders.length) {
      return [
        { time: "9am", sales: 0 },
        { time: "11am", sales: 0 },
        { time: "1pm", sales: 0 },
        { time: "3pm", sales: 0 },
        { time: "5pm", sales: 0 },
        { time: "7pm", sales: 0 },
        { time: "9pm", sales: 0 },
      ];
    }
    const hourly = {};
    validOrders.forEach((o) => {
      const hourStr = formatHourLabelInRestaurantTz(o.createdAt);
      if (!hourStr) return;
      hourly[hourStr] = (hourly[hourStr] || 0) + Number(o.totalAmount || 0);
    });
    return Object.entries(hourly).map(([time, sales]) => ({
      time,
      sales: Math.round(sales * 100) / 100,
    }));
  }, [validOrders]);

  const chartTopItemsData = useMemo(() => {
    const itemMap = {};
    validOrders.forEach((o) => {
      (o.items || []).forEach((item) => {
        const name = item.name || "Item";
        itemMap[name] = (itemMap[name] || 0) + Number(item.qty || 1);
      });
    });
    const sorted = Object.entries(itemMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    if (!sorted.length) {
      return [{ name: "No items yet", count: 0 }];
    }
    return sorted;
  }, [validOrders]);

  const chartOrderTypeData = useMemo(() => {
    const counts = { "Dine-in": 0, "Takeaway": 0, "Online": 0, "Staff": 0 };
    dateFilteredOrders.forEach((o) => {
      const src = o.source || "POS";
      if (src === "ONLINE") counts["Online"] += 1;
      else if (src === "STAFF") counts["Staff"] += 1;
      else if (src === "WALK_IN") counts["Takeaway"] += 1;
      else counts["Dine-in"] += 1;
    });
    const res = Object.entries(counts)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value }));
    return res.length ? res : [{ name: "Dine-in", value: 1 }];
  }, [dateFilteredOrders]);

  // Search & Status Filtering
  const filteredOrders = useMemo(() => {
    return dateFilteredOrders.filter((o) => {
      const status = String(o.status || "").toUpperCase();
      const paymentStatus = String(o.paymentStatus || "").toUpperCase();
      const matchesStatus =
        statusFilter === "All"
          ? true
          : statusFilter === "PAID"
            ? status === "PAID" || paymentStatus === "PAID"
            : statusFilter === "PARTIAL"
              ? paymentStatus === "PARTIAL"
              : statusFilter === "UNPAID"
                ? paymentStatus === "UNPAID" &&
                  status !== "PAID" &&
                  status !== "WAIVED" &&
                  status !== "CANCELLED"
                : status === statusFilter;

      const q = searchQuery.toLowerCase().trim();
      if (!q) return matchesStatus;

      const orderNum = (o.orderNumber || "").toLowerCase();
      const table = (o.tableNo || "").toLowerCase();
      const guest = (o.guestName || "").toLowerCase();
      const party = (o.partyName || "").toLowerCase();
      const method = (o.paymentMethod || "").toLowerCase();
      const placer = (getPlacerName(o) || "").toLowerCase();
      const type = getOrderTypeLabel(o).toLowerCase();
      const splitNames = getPaymentSplits(o)
        .map((s) => String(s?.name || "").toLowerCase())
        .join(" ");

      const matchesSearch =
        orderNum.includes(q) ||
        table.includes(q) ||
        guest.includes(q) ||
        party.includes(q) ||
        method.includes(q) ||
        placer.includes(q) ||
        type.includes(q) ||
        splitNames.includes(q) ||
        (q.includes("split") && isSplitBillOrder(o));

      return matchesStatus && matchesSearch;
    });
  }, [dateFilteredOrders, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / itemsPerPage));
  const currentOrders = useMemo(() => {
    return filteredOrders.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  }, [filteredOrders, currentPage, itemsPerPage]);

  const handleDateRangeChange = (range) => {
    setDateRange(range);
    setCurrentPage(1);
  };

  const handleStatusFilterChange = (status) => {
    setStatusFilter(status);
    setCurrentPage(1);
  };

  const handleSearchChange = (val) => {
    setSearchQuery(val);
    setCurrentPage(1);
  };

  const orderStatusUpper = String(selectedOrder?.status || "").toUpperCase();
  const isOnlineOrder = selectedOrder?.source === "ONLINE";

  return (
    <div className="flex-1 p-4 sm:p-6 space-y-6 max-w-7xl mx-auto pb-24 font-sans">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">Sales Report</h1>
          <p className="text-sm text-zinc-500 font-medium">Your live restaurant performance &amp; transaction overview.</p>
        </div>
        
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-white rounded-xl p-1 border border-zinc-200 shadow-xs">
            {["Today", "This Week", "This Month", "All"].map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => handleDateRangeChange(range)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  dateRange === range 
                    ? "bg-zinc-900 text-white shadow-xs" 
                    : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {range}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchOrders(true)}
            disabled={refreshing || loading}
            className="h-9 px-3 rounded-xl border-zinc-200 text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* STATS ROW */}
      {loading ? (
        <div className="flex justify-center items-center py-10">
          <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat, i) => (
            <Card key={i} className="rounded-2xl border-zinc-200 shadow-xs bg-white">
              <CardContent className="p-5">
                <div className="flex justify-between items-start mb-3">
                  <div className="p-2.5 bg-orange-50 text-orange-600 rounded-xl">
                    <stat.icon className="w-5 h-5" />
                  </div>
                  <Badge variant="outline" className="border-none font-bold text-xs bg-emerald-50 text-emerald-700">
                    <TrendingUp className="w-3 h-3 mr-1" />
                    {stat.trend}
                  </Badge>
                </div>
                <p className="text-zinc-500 text-xs font-bold uppercase tracking-wider">{stat.label}</p>
                <h3 className="text-2xl font-bold text-zinc-900 mt-0.5">{stat.value}</h3>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* CHARTS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sales Over Time (Line Chart) */}
        <Card className="rounded-2xl border-zinc-200 shadow-xs lg:col-span-2 bg-white">
          <CardHeader className="pb-2 border-b border-zinc-100 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-orange-500" />
              <span>Sales Over Time</span>
            </CardTitle>
            <span className="text-xs text-zinc-400 font-medium">{dateRange}</span>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSalesData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: "#71717a", fontSize: 11 }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "#71717a", fontSize: 11 }} />
                  <Tooltip 
                    contentStyle={{ borderRadius: "12px", border: "1px solid #e4e4e7", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)" }}
                    formatter={(val) => [`$${Number(val).toFixed(2)}`, "Sales"]}
                  />
                  <Line type="monotone" dataKey="sales" stroke="#f97316" strokeWidth={3} dot={{ r: 4, fill: "#f97316", strokeWidth: 2, stroke: "#fff" }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Top Items & Order Type */}
        <div className="space-y-6">
          <Card className="rounded-2xl border-zinc-200 shadow-xs bg-white">
            <CardHeader className="pb-2 border-b border-zinc-100">
              <CardTitle className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-orange-500" />
                <span>Top Selling Items</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <div className="h-32 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartTopItemsData} layout="vertical" margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
                    <XAxis type="number" hide />
                    <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: "#3f3f46", fontSize: 11, fontWeight: 600 }} width={110} />
                    <Tooltip cursor={{ fill: "#f4f4f5" }} contentStyle={{ borderRadius: "8px" }} />
                    <Bar dataKey="count" fill="#e4e4e7" radius={[0, 4, 4, 0]}>
                      {chartTopItemsData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={index === 0 ? "#f97316" : "#cbd5e1"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-zinc-200 shadow-xs bg-white">
            <CardHeader className="pb-1 pt-3 border-b border-zinc-100">
              <CardTitle className="text-sm font-bold text-zinc-900 text-center">
                Order Type Distribution
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="h-28 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={chartOrderTypeData} innerRadius={30} outerRadius={48} paddingAngle={2} dataKey="value" stroke="none">
                      {chartOrderTypeData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: "8px" }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-center gap-3 mt-1 flex-wrap">
                {chartOrderTypeData.map((entry, index) => (
                  <div key={entry.name} className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }} />
                    <span className="text-[10px] font-bold text-zinc-600 uppercase">
                      {entry.name} ({entry.value})
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ORDER HISTORY TABLE */}
      <Card className="rounded-2xl border-zinc-200 shadow-xs overflow-hidden bg-white">
        {/* Table Controls Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-100 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-white">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-zinc-900">Recent Transactions</h2>
            <Badge variant="secondary" className="font-mono text-xs px-2 py-0.5 bg-zinc-100 text-zinc-700 border border-zinc-200 font-semibold">
              {filteredOrders.length} {filteredOrders.length === 1 ? "order" : "orders"}
            </Badge>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 w-full lg:w-auto items-stretch sm:items-center">
            {/* Status Filter Pills */}
            <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
              {STATUS_OPTIONS.map((status) => {
                const styles = STATUS_FILTER_STYLES[status] || STATUS_FILTER_STYLES.All;
                const active = statusFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => handleStatusFilterChange(status)}
                    className={`px-3.5 py-2 rounded-xl text-sm font-bold whitespace-nowrap transition-all border-2 shadow-xs ${
                      active ? styles.active : styles.idle
                    }`}
                  >
                    {status}
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-60">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" />
              <Input 
                type="text" 
                placeholder="Search order #, table, guest, split..." 
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="pl-8.5 pr-7 bg-zinc-50 border-zinc-200 rounded-xl h-9 text-xs focus-visible:ring-1 focus-visible:ring-orange-500 font-medium"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
        
        {/* Table Content */}
        <div className="overflow-x-auto min-h-75">
          {loading ? (
            <div className="flex justify-center items-center h-56">
              <Loader2 className="w-8 h-8 animate-spin text-orange-500" />
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-zinc-50 border-b border-zinc-200">
                <TableRow className="hover:bg-transparent border-b border-zinc-200">
                  <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-zinc-600 min-w-36">
                    Order #
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-zinc-600 min-w-44">
                    Table / Guest
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-zinc-600 min-w-28">
                    Items
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-zinc-600 min-w-28">
                    Total
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-zinc-600 min-w-36">
                    Payment
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-zinc-600 min-w-28">
                    Time
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-zinc-600 min-w-28 text-center">
                    Status
                  </TableHead>
                  <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-zinc-600 min-w-24 text-right">
                    Action
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody className="divide-y divide-zinc-100">
                {currentOrders.map((order, i) => {
                  const payment = getPaymentType(order);
                  const PaymentIcon = payment.Icon;
                  const orderType = getOrderTypeLabel(order);
                  const isSelected = selectedOrder?._id === order._id;
                  const grandTotal = getOrderGrandTotal(order);
                  const totalItems = (order.items || []).reduce((acc, it) => acc + (it.qty || 1), 0);
                  const splits = getPaymentSplits(order);
                  const displayStatus = getDisplayStatus(order);

                  return (
                    <TableRow 
                      key={order._id || i}
                      onClick={() => setSelectedOrderId(order._id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected 
                          ? "bg-orange-50/70 hover:bg-orange-50" 
                          : "hover:bg-zinc-50/80"
                      }`}
                    >
                      {/* Order # */}
                      <TableCell className="py-3 px-4 align-middle">
                        <div className="font-bold text-zinc-900 flex items-center gap-1.5 flex-wrap">
                          <span>#{order.orderNumber}</span>
                          <span
                            className={`inline-flex items-center px-1.5 py-0.2 rounded border text-[9px] font-bold uppercase tracking-wider ${getOrderTypeBadgeClass(order)}`}
                          >
                            {orderType}
                          </span>
                          {payment.isSplit ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded border border-violet-300 bg-violet-50 text-violet-800 text-[9px] font-bold uppercase tracking-wider">
                              Split
                            </span>
                          ) : null}
                        </div>
                      </TableCell>

                      {/* Table / Guest */}
                      <TableCell className="py-3 px-3 align-middle">
                        <div className="text-xs">
                          <span className="font-bold text-zinc-800 block">
                            {order.tableNo ? `Table ${order.tableNo}` : "Takeaway / Counter"}
                          </span>
                          {(order.partyName || order.guestName) && (
                            <span className="text-[11px] text-zinc-500 font-medium block truncate max-w-44">
                              {order.partyName || order.guestName}
                              {order.guestCount ? ` · ${order.guestCount} guests` : ""}
                            </span>
                          )}
                          {payment.isSplit && splits.length > 0 ? (
                            <span className="text-[10px] text-violet-700 font-semibold block truncate max-w-44">
                              {splits.length} payers
                              {splits[0]?.name ? ` · ${splits[0].name}` : ""}
                              {splits.length > 1 ? "…" : ""}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>

                      {/* Items */}
                      <TableCell className="py-3 px-3 align-middle text-xs text-zinc-600 font-medium">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 font-semibold text-[11px]">
                          {totalItems} {totalItems === 1 ? "item" : "items"}
                        </span>
                      </TableCell>

                      {/* Total */}
                      <TableCell className="py-3 px-3 align-middle">
                        <div className="font-bold text-zinc-900 text-sm">
                          ${grandTotal.toFixed(2)}
                        </div>
                        {Number(order.tipAmount || 0) > 0 && (
                          <span className="text-[10px] text-emerald-600 font-medium block">
                            +${Number(order.tipAmount).toFixed(2)} tip
                          </span>
                        )}
                      </TableCell>

                      {/* Payment */}
                      <TableCell className="py-3 px-3 align-middle">
                        <div className="flex flex-col items-start gap-1">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider ${payment.className}`}>
                            <PaymentIcon className="w-3 h-3 shrink-0" />
                            <span>{payment.label}</span>
                          </span>
                          {payment.isSplit && splits.length > 0 ? (
                            <span className="text-[10px] text-zinc-500 font-medium max-w-36 truncate">
                              {splits
                                .slice(0, 2)
                                .map((s) => formatSplitMethodLabel(s))
                                .join(" · ")}
                              {splits.length > 2 ? "…" : ""}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>

                      {/* Time */}
                      <TableCell className="py-3 px-3 align-middle text-xs text-zinc-500 font-medium whitespace-nowrap">
                        <div className="flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3 text-zinc-400" />
                          <span>{formatTimeInRestaurantTz(order.createdAt)}</span>
                        </div>
                      </TableCell>

                      {/* Status */}
                      <TableCell className="py-3 px-3 align-middle text-center">
                        <Badge className={`${getStatusBadge(displayStatus)} border px-2 py-0.5 shadow-none font-bold uppercase text-[10px] tracking-wider`}>
                          {displayStatus}
                        </Badge>
                      </TableCell>

                      {/* Action */}
                      <TableCell className="py-3 px-4 align-middle text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs font-semibold text-orange-600 hover:text-orange-700 hover:bg-orange-50"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedOrderId(order._id);
                          }}
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}

                {currentOrders.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-12 text-center text-zinc-500 font-medium">
                      No matching orders found.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </div>
        
        {/* PAGINATION */}
        {!loading && filteredOrders.length > 0 && (
          <div className="p-3.5 border-t border-zinc-100 flex items-center justify-between bg-zinc-50 text-xs text-zinc-600">
            <span>
              Showing <span className="font-semibold text-zinc-900">{(currentPage - 1) * itemsPerPage + 1}</span> to{" "}
              <span className="font-semibold text-zinc-900">{Math.min(currentPage * itemsPerPage, filteredOrders.length)}</span> of{" "}
              <span className="font-semibold text-zinc-900">{filteredOrders.length}</span> orders
            </span>

            <div className="flex items-center gap-2">
              <span className="font-medium mr-2">
                Page {currentPage} of {totalPages}
              </span>
              <Button 
                variant="outline" 
                size="sm"
                className="h-7 px-2 bg-white border-zinc-200"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-0.5" />
                Prev
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                className="h-7 px-2 bg-white border-zinc-200"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                Next
                <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* SIDEBAR SHEET BACKDROP */}
      {selectedOrder && (
        <div
          className="fixed top-16 bottom-0 left-0 right-0 bg-black/30 z-30 transition-opacity"
          onClick={closePanel}
          aria-hidden="true"
        />
      )}

      {/* SIDEBAR SHEET (Matches Today Orders Drawer) */}
      <div 
        className={`fixed top-16 bottom-0 right-0 w-full sm:w-105 xl:w-115 bg-white border-l border-zinc-200 shadow-2xl transition-transform duration-300 z-40 flex flex-col ${
          selectedOrder ? "translate-x-0" : "translate-x-full"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {selectedOrder && (
          <>
            {/* Drawer Header */}
            <div className="p-5 border-b border-zinc-100 flex justify-between items-start bg-zinc-50 shrink-0 gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <h2 className="text-xl font-bold text-zinc-900">Order #{selectedOrder.orderNumber}</h2>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${getOrderTypeBadgeClass(selectedOrder)}`}
                  >
                    {getOrderTypeLabel(selectedOrder)}
                  </span>
                  <Badge className={`${getStatusBadge(getDisplayStatus(selectedOrder))} text-[10px] uppercase font-bold px-2 py-0.5 border shadow-none`}>
                    {getDisplayStatus(selectedOrder)}
                  </Badge>
                  {isSplitBillOrder(selectedOrder) ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-violet-300 bg-violet-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-800">
                      <Users className="w-3 h-3" />
                      Split Bill
                    </span>
                  ) : null}
                </div>
                <p className="text-sm font-semibold text-zinc-800">
                  {(() => {
                    const location = getOrderLocationLabel(selectedOrder);
                    const party = getOrderPartyLabel(selectedOrder);
                    // Takeaway/staff location already uses party name — avoid "Name · Name".
                    if (
                      !party ||
                      String(party).trim().toLowerCase() ===
                        String(location).trim().toLowerCase()
                    ) {
                      return location;
                    }
                    return `${location} · ${party}`;
                  })()}
                </p>
                {getPlacerName(selectedOrder) && (
                  <p className="text-xs font-bold text-zinc-900 mt-1">
                    By {getPlacerName(selectedOrder)}
                    {selectedOrder.processedByRole ? ` (${selectedOrder.processedByRole})` : ""}
                  </p>
                )}
              </div>
              <Button 
                variant="ghost" 
                size="icon" 
                className="rounded-md border border-zinc-400 bg-red-500 text-white hover:bg-red-600 hover:text-white shrink-0" 
                onClick={closePanel}
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* Drawer Content */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
              {/* Order Info */}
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
                        {selectedOrder.source === "STAFF" ? "Staff Member" : "Party / Guest"}
                      </span>
                      <span className="text-zinc-900 font-bold text-right">
                        {selectedOrder.partyName || selectedOrder.guestName}
                      </span>
                    </div>
                  )}
                  {selectedOrder.guestCount != null && (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-zinc-500">Guests / Covers</span>
                      <span className="text-zinc-900 font-bold">{selectedOrder.guestCount}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 font-medium">
                    <span className="text-zinc-500">Placed At</span>
                    <span className="text-zinc-900 font-medium">
                      {formatDateTimeInRestaurantTz(selectedOrder.createdAt)}
                    </span>
                  </div>
                  {selectedOrder.source === "STAFF" && selectedOrder.staffOrderReason && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 mt-2">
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

              <div className="h-px bg-zinc-200" />

              {/* Payment Section */}
              <div>
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">Payment</h3>
                <div className="space-y-3 text-sm">
                  <div className={`rounded-xl border-2 px-4 py-3 flex justify-between items-center ${
                    orderStatusUpper === "WAIVED"
                      ? "bg-slate-100 text-slate-800 border-slate-200"
                      : getPaymentColor(selectedOrder.paymentStatus)
                  }`}>
                    <span className="text-xs font-bold uppercase tracking-wide">Status</span>
                    <span className="text-sm font-black uppercase tracking-tight">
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
                    <div className="flex justify-between text-zinc-500 font-medium gap-3">
                      <span className="shrink-0">Method</span>
                      <span className="text-zinc-800 font-semibold text-right">
                        {selectedOrder.paymentMethod}
                      </span>
                    </div>
                  )}
                  {getPaymentSplits(selectedOrder).length > 0 && (
                      <div className="rounded-xl border-2 border-violet-300 bg-violet-50 px-3 py-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-violet-800 uppercase tracking-wider flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5" />
                            Split Bill
                          </span>
                          <span className="text-[11px] font-bold text-violet-700 bg-white border border-violet-200 rounded-md px-1.5 py-0.5">
                            {getPaymentSplits(selectedOrder).length} payers
                          </span>
                        </div>
                        {getPaymentSplits(selectedOrder).map((split, idx) => {
                          const seatHint = formatSplitSeatHint(split);
                          const tip = Number(split.tipAmount || 0);
                          return (
                            <div
                              key={`${split.name}-${idx}`}
                              className="rounded-lg border border-violet-200 bg-white px-2.5 py-2 space-y-1"
                            >
                              <div className="flex justify-between gap-2 text-sm font-semibold text-zinc-900">
                                <span className="truncate min-w-0">
                                  {split.name || `Payer ${idx + 1}`}
                                </span>
                                <span className="shrink-0 tabular-nums">
                                  ${(Number(split.amount) || 0).toFixed(2)}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-zinc-600">
                                <span className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-0.5">
                                  {formatSplitMethodLabel(split)}
                                </span>
                                {seatHint ? (
                                  <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-sky-800">
                                    {seatHint}
                                  </span>
                                ) : null}
                                {tip > 0 ? (
                                  <span className="text-emerald-700">
                                    +${tip.toFixed(2)} tip
                                    {split.tipMethod ? ` (${split.tipMethod})` : ""}
                                  </span>
                                ) : null}
                              </div>
                              {(Number(split.cashAmount) > 0 ||
                                Number(split.cardAmount) > 0) && (
                                <div className="text-[10px] font-medium text-zinc-500">
                                  {Number(split.cardAmount) > 0
                                    ? `Card $${Number(split.cardAmount).toFixed(2)}`
                                    : null}
                                  {Number(split.cashAmount) > 0 &&
                                  Number(split.cardAmount) > 0
                                    ? " · "
                                    : null}
                                  {Number(split.cashAmount) > 0
                                    ? `Cash $${Number(split.cashAmount).toFixed(2)}`
                                    : null}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  <div className="flex justify-between text-zinc-500 font-medium">
                    <span>Tip</span>
                    <span className="text-zinc-800 font-semibold">${Number(selectedOrder.tipAmount || 0).toFixed(2)}</span>
                  </div>
                </div>
              </div>

              <div className="h-px bg-zinc-200" />
              
              {/* Order Items */}
              <div>
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-4">
                  Order Items ({selectedOrder.items?.length || 0})
                </h3>
                <div className="space-y-3.5">
                  {selectedOrder.items?.map((item, idx) => {
                    const modifierLines = getReceiptModifierLines(item, {
                      includeSubOptions: true,
                    });
                    const baseTotal = getItemBaseTotal(item);
                    const choiceTotal = getItemChoiceTotal(item);
                    const taxTotal = getItemTaxTotal(item);
                    const grandTotal = getItemGrandTotal(item);
                    return (
                    <div key={idx} className="flex justify-between items-start text-sm gap-3">
                      <div className="flex gap-2.5 min-w-0">
                        <span className="text-sm font-black text-zinc-900 shrink-0">{item.qty}x</span>
                        <div className="min-w-0">
                          <span className="text-sm font-bold text-zinc-900 block">{item.name}</span>
                          {item.size && item.size !== "Standard" && (
                            <span className="text-xs text-zinc-600 font-semibold block">Variant: {item.size}</span>
                          )}
                          {modifierLines.map((line, lineIdx) => {
                            const priceSuffix =
                              formatReceiptModifierPriceSuffix(line);
                            return (
                            <span
                              key={`${line.kind}-${lineIdx}`}
                              className={`text-xs mt-0.5 font-semibold block ${
                                line.kind === "choice-sub-option"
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
                                        ? "text-zinc-700"
                                        : "text-zinc-600 italic"
                              }`}
                            >
                              {line.text}
                              {priceSuffix ? (
                                <span className="text-zinc-500 font-bold">
                                  {priceSuffix}
                                </span>
                              ) : null}
                            </span>
                            );
                          })}
                          {item.notes ? (
                            <span className="text-xs text-amber-800 font-semibold italic block mt-0.5">
                              Remark: {item.notes}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-xs tabular-nums space-y-0.5 min-w-[7rem]">
                        <div className="flex justify-between gap-2 text-zinc-500 font-semibold">
                          <span>Base</span>
                          <span className="text-zinc-900">${baseTotal.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between gap-2 text-zinc-500 font-semibold">
                          <span>Tax</span>
                          <span className="text-zinc-900">${taxTotal.toFixed(2)}</span>
                        </div>
                        {choiceTotal > 0 ? (
                          <div className="flex justify-between gap-2 text-orange-600 font-semibold">
                            <span>Choices</span>
                            <span>+${choiceTotal.toFixed(2)}</span>
                          </div>
                        ) : null}
                        <div className="flex justify-between gap-2 border-t border-zinc-200 pt-0.5 text-sm font-bold text-zinc-900">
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
                  <div className="h-px bg-zinc-200" />
                  <div>
                    <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Special Note</h3>
                    <p className="text-sm text-zinc-700 bg-zinc-50 p-3 rounded-xl border border-zinc-200 italic">
                      &quot;{selectedOrder.specialNote}&quot;
                    </p>
                  </div>
                </>
              )}

              <div className="h-px bg-zinc-200" />

              {/* Financial Calculation Breakdown */}
              {(() => {
                const discountPct =
                  selectedOrder.discountPercent != null
                    ? Number(selectedOrder.discountPercent)
                    : selectedOrder.subTotal > 0 && selectedOrder.discountTotal > 0
                      ? Math.round(
                          (selectedOrder.discountTotal / selectedOrder.subTotal) * 1000
                        ) / 10
                      : null;
                const discountLabel =
                  discountPct != null && discountPct > 0
                    ? `Discount (${discountPct}%)`
                    : Number(selectedOrder.discountTotal) > 0
                      ? `Discount ($${Number(selectedOrder.discountTotal).toFixed(2)})`
                      : "Discount";

                const totalHstRate = (() => {
                  const breakdownRatesSum = (selectedOrder.taxBreakdown || []).reduce(
                    (sum, t) => sum + (Number(t.rate) || 0),
                    0
                  );
                  if (breakdownRatesSum > 0) return Math.round(breakdownRatesSum * 10) / 10;
                  const taxableBase = Math.max(
                    0,
                    (selectedOrder.subTotal || 0) - (selectedOrder.discountTotal || 0)
                  );
                  if (taxableBase > 0 && (selectedOrder.taxTotal || 0) > 0) {
                    return Math.round(((selectedOrder.taxTotal || 0) / taxableBase) * 1000) / 10;
                  }
                  if ((selectedOrder.subTotal || 0) > 0 && (selectedOrder.taxTotal || 0) > 0) {
                    return Math.round(((selectedOrder.taxTotal || 0) / (selectedOrder.subTotal || 0)) * 1000) / 10;
                  }
                  return null;
                })();
                const hstLabel = totalHstRate != null && totalHstRate > 0 ? `HST (${totalHstRate}%)` : "HST";

                return (
                  <div className="space-y-2 text-sm bg-zinc-50/80 p-4 rounded-xl border border-zinc-200">
                    <div className="flex justify-between text-zinc-600 font-medium">
                      <span>Subtotal</span>
                      <span className="text-zinc-900 font-semibold">${(selectedOrder.subTotal || 0).toFixed(2)}</span>
                    </div>
                    {Number(selectedOrder.discountTotal || 0) > 0 && (
                      <>
                        <div className="flex justify-between text-emerald-700 font-medium">
                          <span>{discountLabel}</span>
                          <span>-${Number(selectedOrder.discountTotal).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-zinc-600 font-medium">
                          <span>Net Subtotal</span>
                          <span className="text-zinc-900 font-semibold">
                            ${Math.max(0, (selectedOrder.subTotal || 0) - (selectedOrder.discountTotal || 0)).toFixed(2)}
                          </span>
                        </div>
                      </>
                    )}
                    {(Number(selectedOrder.taxTotal || 0) > 0 || (Number(selectedOrder.discountTotal || 0) > 0 && totalHstRate > 0)) && (
                      <div className="flex justify-between text-zinc-600 font-medium">
                        <span>{hstLabel}</span>
                        <span className="text-zinc-900 font-semibold">${(selectedOrder.taxTotal || 0).toFixed(2)}</span>
                      </div>
                    )}
                    {Number(selectedOrder.serviceChargeTotal || 0) > 0 && (
                      <div className="flex justify-between text-zinc-600 font-medium">
                        <span>{selectedOrder.serviceChargeName || "Service Charge"}</span>
                        <span className="text-zinc-900 font-semibold">${Number(selectedOrder.serviceChargeTotal).toFixed(2)}</span>
                      </div>
                    )}
                    {Number(selectedOrder.tipAmount || 0) > 0 && (
                      <>
                        <div className="flex justify-between text-zinc-600 font-medium">
                          <span>Order Total</span>
                          <span className="text-zinc-900 font-semibold">${Number(selectedOrder.totalAmount || 0).toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between text-zinc-600 font-medium">
                          <span>Tip {selectedOrder.tipMethod ? `(${selectedOrder.tipMethod})` : ""}</span>
                          <span className="text-zinc-900 font-semibold">${Number(selectedOrder.tipAmount || 0).toFixed(2)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-base font-bold text-zinc-900 pt-2 border-t border-zinc-200 mt-1">
                      <span>Total</span>
                      <span className="text-orange-600">${getOrderGrandTotal(selectedOrder).toFixed(2)}</span>
                    </div>
                    {selectedOrder.paymentMethod && (
                      <div className="flex justify-between text-xs text-zinc-500 pt-1 border-t border-zinc-200">
                        <span>Payment Method</span>
                        <span className="font-semibold text-zinc-700">{selectedOrder.paymentMethod}</span>
                      </div>
                    )}
                    {getPaymentSplits(selectedOrder).length > 0 && (
                        <div className="pt-2 space-y-1.5 border-t border-zinc-100">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">
                            Split Bill · {getPaymentSplits(selectedOrder).length} payers
                          </p>
                          {getPaymentSplits(selectedOrder).map((split, idx) => {
                            const seatHint = formatSplitSeatHint(split);
                            return (
                              <div
                                key={`ts-split-${idx}`}
                                className="flex justify-between gap-2 text-xs text-zinc-700"
                              >
                                <span className="min-w-0 truncate">
                                  {split.name || `Payer ${idx + 1}`}
                                  {" · "}
                                  {formatSplitMethodLabel(split)}
                                  {seatHint ? ` · ${seatHint}` : ""}
                                </span>
                                <span className="font-semibold shrink-0 tabular-nums">
                                  ${(Number(split.amount) || 0).toFixed(2)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                  </div>
                );
              })()}
            </div>

            {/* Drawer Footer Actions */}
            <div className="p-4 border-t border-zinc-200 shrink-0 bg-white space-y-2">
              {(() => {
                const orderItems = selectedOrder?.items || [];
                const hasBarItems = Boolean(orderItems.some(isBarOrderItem));
                const hasKitchenItems =
                  orderItems.length === 0
                    ? true
                    : orderItems.some((it) => !isBarOrderItem(it));

                const buttonCount =
                  1 + (hasKitchenItems ? 1 : 0) + (hasBarItems ? 1 : 0);
                const gridClass =
                  buttonCount === 3
                    ? "grid-cols-3"
                    : buttonCount === 2
                      ? "grid-cols-2"
                      : "grid-cols-1";

                return (
                  <div className={`grid ${gridClass} gap-2`}>
                    <Button
                      onClick={() => {
                        void openPrintPreview("customer");
                      }}
                      disabled={ticketHistoryLoading}
                      className="h-10 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl shadow-none text-xs"
                    >
                      <Printer className="w-3.5 h-3.5 mr-1" />
                      Receipt
                      {customerPrintSlips && customerPrintSlips.length > 1
                        ? ` (${customerPrintSlips.length})`
                        : ""}
                    </Button>
                    {hasKitchenItems && (
                      <Button
                        onClick={() => {
                          void openPrintPreview("kot");
                        }}
                        disabled={ticketHistoryLoading}
                        variant="outline"
                        className="h-10 border-zinc-200 text-zinc-800 hover:bg-zinc-100 font-bold rounded-xl shadow-none text-xs"
                      >
                        {ticketHistoryLoading && printType === "kot" ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                        ) : (
                          <UtensilsCrossed className="w-3.5 h-3.5 mr-1 text-zinc-600" />
                        )}
                        KOT
                      </Button>
                    )}
                    {hasBarItems && (
                      <Button
                        onClick={() => {
                          void openPrintPreview("bar");
                        }}
                        disabled={ticketHistoryLoading}
                        variant="outline"
                        className="h-10 border-zinc-200 text-zinc-800 hover:bg-zinc-100 font-bold rounded-xl shadow-none text-xs"
                      >
                        {ticketHistoryLoading && printType === "bar" ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                        ) : (
                          <Wine className="w-3.5 h-3.5 mr-1 text-zinc-600" />
                        )}
                        Bar
                      </Button>
                    )}
                  </div>
                );
              })()}
              <Button
                variant="outline"
                className="w-full h-10 rounded-xl border-zinc-300 text-zinc-700 hover:bg-zinc-100 font-bold text-xs"
                onClick={closePanel}
              >
                Close
              </Button>
            </div>
          </>
        )}
      </div>

      {/* RECEIPT / KOT PRINT PREVIEW MODAL */}
      <PrintPreviewModal
        isOpen={isPrintModalOpen}
        onClose={() => {
          setIsPrintModalOpen(false);
          setTicketHistorySlips(null);
        }}
        order={selectedOrder}
        printType={printType}
        kotItems={fallbackKotItems}
        taxBreakdown={selectedOrder?.taxBreakdown || []}
        restaurantDetails={{
          name: selectedOrder?.restaurantName || "TASTY BITES",
        }}
        restaurantName={selectedOrder?.restaurantName || "TASTY BITES"}
        serverName={getPlacerName(selectedOrder || {})}
        guestCount={selectedOrder?.guestCount}
        specialNote={selectedOrder?.specialNote}
        slips={previewSlips}
      />
    </div>
  );
}