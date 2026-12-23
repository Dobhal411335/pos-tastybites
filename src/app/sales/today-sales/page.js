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
import OrderDetailsSidebar from "@/components/sales/OrderDetailsSidebar";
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

const COLORS = [
  "var(--primary)",
  "var(--secondary)",
  "var(--success)",
  "var(--warning)",
  "var(--destructive)",
];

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
    active: "bg-secondary text-secondary-foreground border-secondary-border",
    idle: "bg-outline text-outline-foreground border-outline-border hover:bg-outline-hover",
  },
  PAID: {
    active: "bg-success text-success-foreground border-success-border",
    idle: "bg-success-soft text-success border-success/30 hover:border-success",
  },
  PARTIAL: {
    active: "bg-warning text-white border-warning",
    idle: "bg-warning-soft text-warning border-warning/35 hover:border-warning",
  },
  UNPAID: {
    active: "bg-destructive text-destructive-foreground border-destructive-border",
    idle: "bg-destructive-soft text-destructive border-destructive/30 hover:border-destructive",
  },
  PENDING: {
    active: "bg-primary text-foreground-foreground border-primary-border",
    idle: "bg-primary-soft text-foreground border-primary/35 hover:border-primary/60",
  },
  CONFIRMED: {
    active: "bg-secondary text-secondary-foreground border-secondary-border",
    idle: "bg-secondary-soft text-secondary border-secondary/35 hover:border-secondary",
  },
  WAIVED: {
    active: "bg-secondary text-secondary-foreground border-secondary-border",
    idle: "bg-surface-muted text-muted-foreground border-border hover:border-secondary/50",
  },
  CANCELLED: {
    active: "bg-destructive text-destructive-foreground border-destructive-border",
    idle: "bg-destructive-soft text-destructive border-destructive/35 hover:border-destructive",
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
      className: "bg-surface-muted text-foreground border-border",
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
      className: "bg-secondary-soft text-secondary border-sky-200",
      isSplit: false,
      splitCount: 0,
    };
  }

  // Case F: Card Only
  if (hasCard) {
    return {
      label: cardBrand ? `Card · ${cardBrand}` : "Card",
      Icon: CreditCard,
      className: "bg-secondary-soft text-secondary border-sky-200",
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
    className: "bg-surface-muted text-foreground border-border",
    isSplit: false,
    splitCount: 0,
  };
}

const getStatusBadge = (status) => {
  switch (status?.toUpperCase()) {
    case "CONFIRMED":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "CANCELLED":
      return "bg-destructive-soft text-destructive border-destructive/35";
    case "WAIVED":
      return "bg-surface-muted text-foreground border-border";
    case "PENDING":
      return "bg-amber-100 text-amber-700 border-amber-200";
    case "PAID":
      return "bg-secondary-soft text-secondary border-secondary/35";
    case "PARTIAL":
      return "bg-amber-100 text-amber-800 border-amber-300";
    case "UNPAID":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "COMPLETED":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    default:
      return "bg-surface-muted text-foreground border-border";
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
      return "bg-destructive-soft text-red-800 border-destructive/35";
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
          <h1 className="text-2xl font-bold text-foreground">Sales Report</h1>
          <p className="text-sm text-muted-foreground font-medium">Your live restaurant performance &amp; transaction overview.</p>
        </div>
        
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-surface rounded-xl p-1 border border-border shadow-xs">
            {["Today", "This Week", "This Month", "All"].map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => handleDateRangeChange(range)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  dateRange === range 
                    ? "bg-secondary text-white shadow-xs" 
                    : "text-muted-foreground hover:bg-surface-muted"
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
            className="h-9 px-3 rounded-xl border-border text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* STATS ROW */}
      {loading ? (
        <div className="flex justify-center items-center py-10">
          <Loader2 className="w-8 h-8 animate-spin text-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat, i) => (
            <Card key={i} className="rounded-2xl border-border shadow-xs bg-surface">
              <CardContent className="p-5">
                <div className="flex justify-between items-start mb-3">
                  <div className="p-2.5 bg-primary-soft text-foreground rounded-xl">
                    <stat.icon className="w-5 h-5" />
                  </div>
                  <Badge variant="outline" className="border-none font-bold text-xs bg-emerald-50 text-emerald-700">
                    <TrendingUp className="w-3 h-3 mr-1" />
                    {stat.trend}
                  </Badge>
                </div>
                <p className="text-muted-foreground text-xs font-bold uppercase tracking-wider">{stat.label}</p>
                <h3 className="text-2xl font-bold text-foreground mt-0.5">{stat.value}</h3>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* CHARTS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sales Over Time (Line Chart) */}
        <Card className="rounded-2xl border-border shadow-xs lg:col-span-2 bg-surface">
          <CardHeader className="pb-2 border-b border-border flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-foreground" />
              <span>Sales Over Time</span>
            </CardTitle>
            <span className="text-xs text-muted-foreground font-medium">{dateRange}</span>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSalesData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                  <Tooltip 
                    contentStyle={{ borderRadius: "12px", border: "1px solid var(--border)", backgroundColor: "var(--surface)", color: "var(--foreground)", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)" }}
                    formatter={(val) => [`$${Number(val).toFixed(2)}`, "Sales"]}
                  />
                  <Line type="monotone" dataKey="sales" stroke="var(--primary)" strokeWidth={3} dot={{ r: 4, fill: "var(--primary)", strokeWidth: 2, stroke: "var(--surface)" }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Top Items & Order Type */}
        <div className="space-y-6">
          <Card className="rounded-2xl border-border shadow-xs bg-surface">
            <CardHeader className="pb-2 border-b border-border">
              <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-foreground" />
                <span>Top Selling Items</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <div className="h-32 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartTopItemsData} layout="vertical" margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
                    <XAxis type="number" hide />
                    <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: "var(--foreground)", fontSize: 11, fontWeight: 600 }} width={110} />
                    <Tooltip cursor={{ fill: "var(--surface-muted)" }} contentStyle={{ borderRadius: "8px", border: "1px solid var(--border)", backgroundColor: "var(--surface)", color: "var(--foreground)" }} />
                    <Bar dataKey="count" fill="var(--border)" radius={[0, 4, 4, 0]}>
                      {chartTopItemsData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={index === 0 ? "var(--primary)" : "var(--border)"} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border shadow-xs bg-surface">
            <CardHeader className="pb-1 pt-3 border-b border-border">
              <CardTitle className="text-sm font-bold text-foreground text-center">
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
                    <span className="text-[10px] font-bold text-muted-foreground uppercase">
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
      <Card className="rounded-2xl border-border shadow-xs overflow-hidden bg-surface">
        {/* Table Controls Header */}
        <div className="p-4 sm:p-5 border-b border-border flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-surface">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-foreground">Recent Transactions</h2>
            <Badge variant="secondary" className="font-mono text-xs px-2 py-0.5 bg-surface-muted text-foreground border border-border font-semibold">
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
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input 
                type="text" 
                placeholder="Search order #, table, guest, split..." 
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="pl-8.5 pr-7 bg-surface-muted border-border rounded-xl h-9 text-xs focus-visible:ring-1 focus-visible:ring-ring font-medium"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-muted-foreground"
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
              <Loader2 className="w-8 h-8 animate-spin text-foreground" />
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-surface-muted border-b border-border">
                <TableRow className="hover:bg-transparent border-b border-border">
                  <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground min-w-36">
                    Order #
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground min-w-44">
                    Table / Guest
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground min-w-28">
                    Items
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground min-w-28">
                    Total
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground min-w-36">
                    Payment
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground min-w-28">
                    Time
                  </TableHead>
                  <TableHead className="py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground min-w-28 text-center">
                    Status
                  </TableHead>
                  <TableHead className="py-3 px-4 text-[11px] font-bold uppercase tracking-wider text-muted-foreground min-w-24 text-right">
                    Action
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody className="divide-y divide-border">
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
                          ? "bg-primary-soft hover:bg-primary-soft" 
                          : "hover:bg-surface-muted"
                      }`}
                    >
                      {/* Order # */}
                      <TableCell className="py-3 px-4 align-middle">
                        <div className="font-bold text-foreground flex items-center gap-1.5 flex-wrap">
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
                          <span className="font-bold text-foreground block">
                            {order.tableNo ? `Table ${order.tableNo}` : "Takeaway / Counter"}
                          </span>
                          {(order.partyName || order.guestName) && (
                            <span className="text-[11px] text-muted-foreground font-medium block truncate max-w-44">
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
                      <TableCell className="py-3 px-3 align-middle text-xs text-muted-foreground font-medium">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-muted text-foreground font-semibold text-[11px]">
                          {totalItems} {totalItems === 1 ? "item" : "items"}
                        </span>
                      </TableCell>

                      {/* Total */}
                      <TableCell className="py-3 px-3 align-middle">
                        <div className="font-bold text-foreground text-sm">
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
                            <span className="text-[10px] text-muted-foreground font-medium max-w-36 truncate">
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
                      <TableCell className="py-3 px-3 align-middle text-xs text-muted-foreground font-medium whitespace-nowrap">
                        <div className="flex items-center gap-1 font-mono">
                          <Clock className="w-3 h-3 text-muted-foreground" />
                          <span>{formatTimeInRestaurantTz(order.createdAt)}</span>
                        </div>
                      </TableCell>

                      {/* Status */}
                      <TableCell className="py-3 px-3 align-middle text-center">
                        <Badge className={`${getStatusBadge(displayStatus)} border px-2 py-0.5 shadow-none font-bold uppercase text-foreground text-[10px] tracking-wider`}>
                          {displayStatus}
                        </Badge>
                      </TableCell>

                      {/* Action */}
                      <TableCell className="py-3 px-4 align-middle text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs font-semibold text-foreground hover:text-foreground-hover hover:bg-primary-soft"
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
                    <TableCell colSpan={8} className="py-12 text-center text-muted-foreground font-medium">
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
          <div className="p-3.5 border-t border-border flex items-center justify-between bg-surface-muted text-xs text-muted-foreground">
            <span>
              Showing <span className="font-semibold text-foreground">{(currentPage - 1) * itemsPerPage + 1}</span> to{" "}
              <span className="font-semibold text-foreground">{Math.min(currentPage * itemsPerPage, filteredOrders.length)}</span> of{" "}
              <span className="font-semibold text-foreground">{filteredOrders.length}</span> orders
            </span>

            <div className="flex items-center gap-2">
              <span className="font-medium mr-2">
                Page {currentPage} of {totalPages}
              </span>
              <Button 
                variant="outline" 
                size="sm"
                className="h-7 px-2 bg-surface border-border"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-0.5" />
                Prev
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                className="h-7 px-2 bg-surface border-border"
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

      {(() => {
        const orderItems = selectedOrder?.items || [];
        const hasBarItems = Boolean(orderItems.some(isBarOrderItem));
        const hasKitchenItems =
          orderItems.length === 0
            ? true
            : orderItems.some((it) => !isBarOrderItem(it));
        const receiptLabel =
          customerPrintSlips && customerPrintSlips.length > 1
            ? `Receipt (${customerPrintSlips.length})`
            : "Receipt";

        return (
          <OrderDetailsSidebar
            order={selectedOrder}
            onClose={closePanel}
            showBackdrop
            statusLabel={selectedOrder ? getDisplayStatus(selectedOrder) : ""}
            statusBadgeClass={(o) => getStatusBadge(getDisplayStatus(o))}
            paymentBadgeClass={(s) => getPaymentColor(s)}
            headerBadges={
              selectedOrder && isSplitBillOrder(selectedOrder) ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-violet-300 bg-violet-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-800">
                  <Users className="w-3 h-3" />
                  Split Bill
                </span>
              ) : null
            }
            actions={[
              {
                key: "receipt",
                label: receiptLabel,
                icon: Printer,
                disabled: ticketHistoryLoading,
                onClick: () => {
                  void openPrintPreview("customer");
                },
                className: "bg-primary hover:bg-primary-hover text-white",
              },
              hasKitchenItems && {
                key: "kot",
                label: "KOT",
                icon: UtensilsCrossed,
                variant: "outline",
                disabled: ticketHistoryLoading,
                loading: ticketHistoryLoading && printType === "kot",
                onClick: () => {
                  void openPrintPreview("kot");
                },
                className: "border-border text-foreground hover:bg-surface-muted",
              },
              hasBarItems && {
                key: "bar",
                label: "Bar",
                icon: Wine,
                variant: "outline",
                disabled: ticketHistoryLoading,
                loading: ticketHistoryLoading && printType === "bar",
                onClick: () => {
                  void openPrintPreview("bar");
                },
                className: "border-border text-foreground hover:bg-surface-muted",
              },
            ]}
          />
        );
      })()}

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