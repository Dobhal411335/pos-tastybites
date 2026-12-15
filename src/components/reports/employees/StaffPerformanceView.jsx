"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  CreditCard,
  DollarSign,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  UserCheck,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { employeeFetch } from "@/lib/employeeFetch";

function formatMoney(val) {
  return `$${(Number(val) || 0).toFixed(2)}`;
}

function formatTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const TARGET_BADGE = {
  COUNTER: { label: "Counter", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  RECEIPT: { label: "Receipt", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  KITCHEN: { label: "Kitchen", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  BAR: { label: "Bar", cls: "bg-purple-50 text-purple-700 border-purple-200" },
};

function getOrderGrandTotal(order) {
  return (Number(order?.totalAmount) || 0) + (Number(order?.tipAmount) || 0);
}

export default function StaffPerformanceView({ mode = "sales" }) {
  const [data, setData] = useState(null);
  const [printers, setPrinters] = useState([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Export & Print Dialog
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [showPrinterList, setShowPrinterList] = useState(false);
  const [exportingKind, setExportingKind] = useState(null);
  const [printingPrinterId, setPrintingPrinterId] = useState(null);

  // Order Detail Modal
  const [isOrderOpen, setIsOrderOpen] = useState(false);
  const [orderDetailLoading, setOrderDetailLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);

  const fetcher = useCallback(
    (url, init = {}) =>
      mode === "sales"
        ? employeeFetch(url, { cache: "no-store", ...init })
        : fetch(url, { cache: "no-store", credentials: "include", ...init }),
    [mode]
  );

  const loadData = useCallback(
    async (empIdOverride = null) => {
      setLoading(true);
      try {
        const targetId = empIdOverride ?? selectedEmployeeId;
        const query = targetId ? `?employeeId=${encodeURIComponent(targetId)}` : "";
        const [perfRes, printerRes] = await Promise.all([
          fetcher(`/api/sales/staff-performance${query}`),
          fetcher("/api/sales/printers"),
        ]);

        const perfJson = await perfRes.json();
        if (!perfRes.ok || !perfJson.success) {
          throw new Error(perfJson.message || "Failed to load staff performance");
        }
        setData(perfJson.data);
        if (perfJson.data?.employee?.id && !targetId) {
          setSelectedEmployeeId(perfJson.data.employee.id);
        }

        if (printerRes.ok) {
          const printerJson = await printerRes.json();
          if (printerJson.success && Array.isArray(printerJson.data)) {
            setPrinters(printerJson.data.filter((p) => p.enabled !== false));
          }
        }
      } catch (err) {
        toast.error(err.message || "Failed to load today's performance");
      } finally {
        setLoading(false);
      }
    },
    [fetcher, selectedEmployeeId]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [perfRes, printerRes] = await Promise.all([
          fetcher("/api/sales/staff-performance"),
          fetcher("/api/sales/printers"),
        ]);

        const perfJson = await perfRes.json();
        if (!perfRes.ok || !perfJson.success) {
          throw new Error(perfJson.message || "Failed to load staff performance");
        }
        if (!cancelled) {
          setData(perfJson.data);
          if (perfJson.data?.employee?.id) {
            setSelectedEmployeeId(perfJson.data.employee.id);
          }
        }

        if (printerRes.ok) {
          const printerJson = await printerRes.json();
          if (!cancelled && printerJson.success && Array.isArray(printerJson.data)) {
            setPrinters(printerJson.data.filter((p) => p.enabled !== false));
          }
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(err.message || "Failed to load today's performance");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetcher]);

  const handleEmployeeChange = (nextId) => {
    setSelectedEmployeeId(nextId);
    void loadData(nextId);
  };

  const handleExportDownload = async (format) => {
    if (!data?.employee?.id) return;
    setExportingKind(format);
    try {
      const url = `/api/sales/staff-performance/export?format=${format}&employeeId=${encodeURIComponent(data.employee.id)}`;
      const res = await fetcher(url);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.message || `Failed to export ${format.toUpperCase()}`);
      }
      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const ext = format === "excel" ? "xlsx" : "pdf";
      const slug = data.employee.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `staff-performance-${slug}-${data.date}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);
      toast.success(`Exported ${ext.toUpperCase()} report`);
    } catch (err) {
      toast.error(err.message || "Export failed");
    } finally {
      setExportingKind(null);
    }
  };

  const handlePrintToPrinter = async (printer) => {
    if (!data?.employee?.id) return;
    setPrintingPrinterId(String(printer._id));
    try {
      const res = await fetcher("/api/sales/staff-performance/print", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          printerId: String(printer._id),
          employeeId: data.employee.id,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to send print job");
      }
      toast.success(json.message || `Sent to ${printer.name}`);
    } catch (err) {
      toast.error(err.message || "Failed to print to printer");
    } finally {
      setPrintingPrinterId(null);
    }
  };

  const handleOrderClick = async (ord) => {
    setIsOrderOpen(true);
    setOrderDetailLoading(true);
    setSelectedOrder(null);
    try {
      const res = await fetcher(`/api/orders/${encodeURIComponent(ord.orderId)}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to load order details");
      }
      setSelectedOrder(json.data);
    } catch (err) {
      toast.error(err.message || "Failed to load order details");
      setIsOrderOpen(false);
    } finally {
      setOrderDetailLoading(false);
    }
  };

  const sortedPrinters = useMemo(() => {
    const priority = { BAR: 0, COUNTER: 1, RECEIPT: 2, KITCHEN: 3 };
    return [...printers].sort((a, b) => {
      const pa = priority[String(a.target || "").toUpperCase()] ?? 9;
      const pb = priority[String(b.target || "").toUpperCase()] ?? 9;
      if (pa !== pb) return pa - pb;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }, [printers]);

  const filteredOrders = useMemo(() => {
    const list = data?.orders || [];
    const q = orderSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (ord) =>
        String(ord.orderNumber || "").toLowerCase().includes(q) ||
        String(ord.tableNo || "").toLowerCase().includes(q) ||
        String(ord.guest || "").toLowerCase().includes(q) ||
        String(ord.paymentLabel || "").toLowerCase().includes(q)
    );
  }, [data?.orders, orderSearch]);

  return (
    <div className="space-y-5 pb-8">
      {/* 1. Header: Heading + Sub-description only */}
      <div className="border-b border-zinc-200 pb-4">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-2xl font-bold text-zinc-900 flex items-center gap-2">
            <UserCheck className="w-6 h-6 text-sky-600" />
            Staff Performance
          </h1>
          <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-200 font-semibold">
            Today Only{data?.date ? ` • ${data.date}` : ""}
          </Badge>
        </div>
        <p className="text-sm text-zinc-500 mt-1">
          Same-day orders, table service, payment methods, tips earned, login/logout hours, and payout summary.
        </p>
      </div>

      {/* 2. Filter & Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
          {data?.canSwitchEmployee && Array.isArray(data.employeesList) && data.employeesList.length > 0 && (
            <Select value={selectedEmployeeId || data.employee?.id || ""} onValueChange={handleEmployeeChange}>
              <SelectTrigger className="w-60 bg-white border-zinc-200 h-9">
                <SelectValue placeholder="Select employee..." />
              </SelectTrigger>
              <SelectContent className="bg-white max-h-72">
                {data.employeesList.map((emp) => (
                  <SelectItem key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Filter order #, table, payment..."
              className="pl-9 h-9 bg-white border-zinc-200 text-sm"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadData()}
            disabled={loading}
            className="gap-1.5 bg-white h-9"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        <Button
          type="button"
          onClick={() => {
            setShowPrinterList(false);
            setIsExportOpen(true);
          }}
          disabled={!data}
          className="gap-2 bg-sky-600 hover:bg-sky-700 text-white h-9 px-4"
        >
          <Download className="w-4 h-4" />
          Export
        </Button>
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center py-16 text-zinc-500 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Loading today&apos;s staff performance...</span>
        </div>
      ) : !data ? (
        <Card className="border-zinc-200 bg-white">
          <CardContent className="py-10 text-center text-sm text-zinc-500">
            No performance data available for today.
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Employee Banner */}
          <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-sky-100 text-sky-700 font-bold flex items-center justify-center text-sm">
                {data.employee.name
                  .split(" ")
                  .map((p) => p[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div>
                <div className="font-bold text-zinc-900 text-base flex items-center gap-2">
                  {data.employee.name}
                  <Badge variant="secondary" className="text-xs">
                    {data.employee.role}
                  </Badge>
                </div>
                <div className="text-xs text-zinc-500">
                  {data.employee.employeeCode ? `ID: ${data.employee.employeeCode} • ` : ""}
                  Tip Mode:{" "}
                  {data.tips.receiveOwnTips
                    ? "Keep Own Tips"
                    : data.tips.tipPercent > 0
                      ? `${data.tips.tipPercent}% of Tip Pool`
                      : "No Tip Allocation"}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs uppercase tracking-wide text-zinc-500 font-semibold">Total Pay To Be Paid Today</div>
              <div className="text-2xl font-extrabold text-emerald-700">{formatMoney(data.pay.totalPayDueToday)}</div>
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-zinc-200 bg-white shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
                  <span>ORDERS &amp; TABLES</span>
                  <ShoppingBag className="w-4 h-4 text-sky-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-zinc-900">
                  {data.salesSummary.completedOrders}{" "}
                  <span className="text-sm font-normal text-zinc-500">/ {data.salesSummary.totalOrders} total</span>
                </div>
                <div className="mt-1 text-xs text-zinc-500 flex items-center gap-1">
                  <UtensilsCrossed className="w-3.5 h-3.5" />
                  {data.salesSummary.tablesServed} tables served
                  {data.salesSummary.tableNames?.length > 0
                    ? ` (${data.salesSummary.tableNames.slice(0, 4).join(", ")}${data.salesSummary.tableNames.length > 4 ? "…" : ""})`
                    : ""}
                </div>
              </CardContent>
            </Card>

            <Card className="border-zinc-200 bg-white shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
                  <span>TOTAL SALES (TODAY)</span>
                  <CreditCard className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-zinc-900">{formatMoney(data.salesSummary.sales)}</div>
                <div className="mt-1 text-xs text-zinc-500">
                  Gross: {formatMoney(data.salesSummary.grossTotal)} • Disc: {formatMoney(data.salesSummary.discounts)}
                </div>
              </CardContent>
            </Card>

            <Card className="border-zinc-200 bg-white shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
                  <span>TIPS / GRATUITY EARNED</span>
                  <Sparkles className="w-4 h-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-amber-700">{formatMoney(data.pay.earnedTips)}</div>
                <div className="mt-1 text-xs text-zinc-500">
                  Collected on orders: {formatMoney(data.tips.collectedTips)}
                </div>
              </CardContent>
            </Card>

            <Card className="border-zinc-200 bg-white shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
                  <span>HOURS &amp; LABOR PAY</span>
                  <Clock className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-zinc-900">{data.pay.hours} hrs</div>
                <div className="mt-1 text-xs text-zinc-500 flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5" />
                  Rate {formatMoney(data.pay.hourlyRate)}/hr • Labor {formatMoney(data.pay.laborPay)}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Payment Breakdown + Login/Logout Timings */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border-zinc-200 bg-white shadow-sm">
              <CardHeader className="pb-3 border-b border-zinc-100">
                <CardTitle className="text-base font-bold text-zinc-900">Payment Methods (Today)</CardTitle>
                <CardDescription className="text-xs">Card, Cash, and other tender totals collected today.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {data.paymentMethods.length === 0 ? (
                  <p className="p-4 text-sm text-zinc-500">No completed payments recorded today.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-semibold">Method</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Orders</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {data.paymentMethods.map((pm) => (
                        <tr key={pm.method}>
                          <td className="px-4 py-2.5 font-medium text-zinc-900">{pm.method}</td>
                          <td className="px-4 py-2.5 text-right text-zinc-600">{pm.orders}</td>
                          <td className="px-4 py-2.5 text-right font-semibold text-zinc-900">{formatMoney(pm.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            <Card className="border-zinc-200 bg-white shadow-sm">
              <CardHeader className="pb-3 border-b border-zinc-100">
                <CardTitle className="text-base font-bold text-zinc-900">Login &amp; Logout Timing (Today)</CardTitle>
                <CardDescription className="text-xs">Hourly work punches and shift duration.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {data.attendance.length === 0 ? (
                  <p className="p-4 text-sm text-zinc-500">No clock-in punches recorded today.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-semibold">Login</th>
                        <th className="text-left px-4 py-2.5 font-semibold">Logout</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Hours</th>
                        <th className="text-right px-4 py-2.5 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {data.attendance.map((att) => (
                        <tr key={att.id}>
                          <td className="px-4 py-2.5 font-medium text-zinc-900">{formatTime(att.clockIn)}</td>
                          <td className="px-4 py-2.5 text-zinc-700">
                            {att.clockOut ? formatTime(att.clockOut) : <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Active</Badge>}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-zinc-900">{att.workedHours}h</td>
                          <td className="px-4 py-2.5 text-right text-xs text-zinc-600">{att.shiftStatus || att.attendanceStatus || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>

          {/* All Orders & Table Orders Table */}
          <Card className="border-zinc-200 bg-white shadow-sm">
            <CardHeader className="pb-3 border-b border-zinc-100">
              <CardTitle className="text-base font-bold text-zinc-900">
                Orders &amp; Table Orders Processed Today ({filteredOrders.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Click any order row to view full item breakdown, taxes, discounts, and payment details.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              {filteredOrders.length === 0 ? (
                <p className="p-6 text-center text-sm text-zinc-500">No orders processed today.</p>
              ) : (
                <table className="w-full text-sm min-w-[760px]">
                  <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
                    <tr>
                      <th className="text-left px-4 py-2.5 font-semibold">Order #</th>
                      <th className="text-left px-4 py-2.5 font-semibold">Time</th>
                      <th className="text-left px-4 py-2.5 font-semibold">Table / Guest</th>
                      <th className="text-left px-4 py-2.5 font-semibold">Type</th>
                      <th className="text-left px-4 py-2.5 font-semibold">Items</th>
                      <th className="text-left px-4 py-2.5 font-semibold">Payment</th>
                      <th className="text-right px-4 py-2.5 font-semibold">Tip</th>
                      <th className="text-right px-4 py-2.5 font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredOrders.map((ord) => (
                      <tr
                        key={ord.orderId}
                        onClick={() => handleOrderClick(ord)}
                        className="hover:bg-sky-50/60 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-2.5 font-semibold text-sky-700 underline-offset-2 hover:underline">
                          {ord.orderNumber}
                        </td>
                        <td className="px-4 py-2.5 text-zinc-600">{formatTime(ord.createdAt)}</td>
                        <td className="px-4 py-2.5 text-zinc-900 font-medium">
                          {ord.tableNo
                            ? /^table\b/i.test(String(ord.tableNo).trim())
                              ? ord.tableNo
                              : `Table ${ord.tableNo}`
                            : ord.guest || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-zinc-600">{ord.orderTypeLabel}</td>
                        <td className="px-4 py-2.5 text-zinc-600 max-w-xs truncate" title={ord.itemSummary}>
                          {ord.itemCount} • {ord.itemSummary}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant="outline" className="text-xs font-medium">
                            {ord.paymentLabel || "Unpaid"}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right text-amber-700 font-medium">{formatMoney(ord.tipAmount)}</td>
                        <td className="px-4 py-2.5 text-right font-bold text-zinc-900">{formatMoney(ord.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Export & Printer Dialog */}
      <Dialog open={isExportOpen} onOpenChange={setIsExportOpen}>
        <DialogContent className="sm:max-w-lg bg-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="w-5 h-5 text-sky-600" />
              Export &amp; Print Staff Performance
            </DialogTitle>
            <DialogDescription>
              Export all today&apos;s data for {data?.employee?.name || "this employee"} as PDF or Excel, or send directly to a POS printer.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(exportingKind)}
                onClick={() => handleExportDownload("pdf")}
                className="h-12 justify-start gap-3 bg-white hover:bg-rose-50 hover:border-rose-300"
              >
                {exportingKind === "pdf" ? (
                  <Loader2 className="w-5 h-5 animate-spin text-rose-600" />
                ) : (
                  <FileText className="w-5 h-5 text-rose-600" />
                )}
                <div className="text-left">
                  <div className="font-semibold text-sm text-zinc-900">Export by PDF</div>
                  <div className="text-[11px] text-zinc-500">Full summary &amp; orders (.pdf)</div>
                </div>
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={Boolean(exportingKind)}
                onClick={() => handleExportDownload("excel")}
                className="h-12 justify-start gap-3 bg-white hover:bg-emerald-50 hover:border-emerald-300"
              >
                {exportingKind === "excel" ? (
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                ) : (
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                )}
                <div className="text-left">
                  <div className="font-semibold text-sm text-zinc-900">Export by Excel</div>
                  <div className="text-[11px] text-zinc-500">Multi-sheet workbook (.xlsx)</div>
                </div>
              </Button>
            </div>

            <div className="border-t border-zinc-200 pt-4 space-y-3">
              <Button
                type="button"
                variant={showPrinterList ? "secondary" : "outline"}
                onClick={() => setShowPrinterList((prev) => !prev)}
                className="w-full h-11 justify-between px-4"
              >
                <span className="flex items-center gap-2 font-semibold text-sm">
                  <Printer className="w-4 h-4 text-emerald-600" />
                  Print to Printer ({sortedPrinters.length} active)
                </span>
                <span className="text-xs text-zinc-500">
                  {showPrinterList ? "Hide printers" : "Show printer commands"}
                </span>
              </Button>

              {showPrinterList && (
                <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3">
                  {sortedPrinters.length === 0 ? (
                    <p className="text-xs text-zinc-500 text-center py-2">
                      No enabled POS printers found.
                    </p>
                  ) : (
                    sortedPrinters.map((printer) => {
                      const pid = String(printer._id);
                      const isPrinting = printingPrinterId === pid;
                      const targetKey = String(printer.target || "RECEIPT").toUpperCase();
                      const badge = TARGET_BADGE[targetKey] || {
                        label: targetKey,
                        cls: "bg-zinc-100 text-zinc-700 border-zinc-200",
                      };
                      return (
                        <Button
                          key={pid}
                          type="button"
                          variant="outline"
                          disabled={Boolean(printingPrinterId)}
                          onClick={() => handlePrintToPrinter(printer)}
                          className="w-full h-auto py-2.5 px-3 bg-white hover:bg-emerald-50 hover:border-emerald-300 justify-between"
                        >
                          <div className="flex items-center gap-2.5 text-left">
                            {isPrinting ? (
                              <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
                            ) : (
                              <Printer className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                            <div>
                              <div className="text-sm font-semibold text-zinc-900">{printer.name}</div>
                              <div className="text-[11px] text-zinc-500">
                                {printer.connectionType || "LAN"}
                                {printer.host ? ` • ${printer.host}` : ""}
                              </div>
                            </div>
                          </div>
                          <Badge variant="outline" className={`text-[10px] ${badge.cls}`}>
                            {badge.label}
                          </Badge>
                        </Button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Order Detail Modal */}
      <Dialog open={isOrderOpen} onOpenChange={setIsOrderOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto bg-white">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2 pr-6">
              <span>Order {selectedOrder?.orderNumber || "Details"}</span>
              {selectedOrder?.status && (
                <Badge variant="outline" className="text-xs">
                  {selectedOrder.status}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              {selectedOrder
                ? `${formatTime(selectedOrder.createdAt)} • ${
                    selectedOrder.tableNo ? `Table ${selectedOrder.tableNo}` : selectedOrder.partyName || selectedOrder.guestName || "Takeaway"
                  }${selectedOrder.paymentMethod ? ` • ${selectedOrder.paymentMethod}` : ""}`
                : "Loading order details..."}
            </DialogDescription>
          </DialogHeader>

          {orderDetailLoading ? (
            <div className="flex items-center justify-center py-12 text-zinc-500 gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Loading order details...</span>
            </div>
          ) : !selectedOrder ? (
            <p className="text-sm text-zinc-500 py-6 text-center">Order details unavailable.</p>
          ) : (
            <div className="space-y-4">
              {/* Items List */}
              <div className="rounded-lg border border-zinc-200 divide-y divide-zinc-100">
                {(selectedOrder.items || []).map((item, idx) => {
                  const qty = Number(item.quantity) || 1;
                  const lineTotal =
                    item.lineTotal != null
                      ? Number(item.lineTotal)
                      : (Number(item.price) || 0) * qty;
                  return (
                    <div key={`${item._id || idx}`} className="p-3 flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-zinc-900">
                          {qty}x {item.name}
                          {item.size ? <span className="text-xs text-zinc-500 font-normal"> ({item.size})</span> : null}
                        </div>
                        {Array.isArray(item.options) && item.options.length > 0 && (
                          <div className="text-xs text-zinc-500">
                            {item.options.map((o) => (typeof o === "string" ? o : o.name)).filter(Boolean).join(", ")}
                          </div>
                        )}
                        {item.notes && (
                          <div className="text-xs text-amber-700 italic">Note: {item.notes}</div>
                        )}
                      </div>
                      <div className="text-sm font-semibold text-zinc-900 tabular-nums">
                        {formatMoney(lineTotal)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {selectedOrder.specialNote && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700 italic">
                  Special Note: &quot;{selectedOrder.specialNote}&quot;
                </div>
              )}

              {/* Financial Breakdown */}
              <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-4 space-y-2 text-sm">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal</span>
                  <span className="font-semibold text-zinc-900">{formatMoney(selectedOrder.subTotal)}</span>
                </div>
                {Number(selectedOrder.discountTotal || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span>-{formatMoney(selectedOrder.discountTotal)}</span>
                  </div>
                )}
                {Number(selectedOrder.taxTotal || 0) > 0 && (
                  <div className="flex justify-between text-zinc-600">
                    <span>Tax / HST</span>
                    <span className="font-semibold text-zinc-900">{formatMoney(selectedOrder.taxTotal)}</span>
                  </div>
                )}
                {Number(selectedOrder.serviceChargeTotal || 0) > 0 && (
                  <div className="flex justify-between text-zinc-600">
                    <span>{selectedOrder.serviceChargeName || "Service Charge"}</span>
                    <span className="font-semibold text-zinc-900">{formatMoney(selectedOrder.serviceChargeTotal)}</span>
                  </div>
                )}
                {Number(selectedOrder.tipAmount || 0) > 0 && (
                  <div className="flex justify-between text-amber-700">
                    <span>Tip {selectedOrder.tipMethod ? `(${selectedOrder.tipMethod})` : ""}</span>
                    <span className="font-semibold">{formatMoney(selectedOrder.tipAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold text-zinc-900 pt-2 border-t border-zinc-200">
                  <span>Grand Total</span>
                  <span className="text-sky-700">{formatMoney(getOrderGrandTotal(selectedOrder))}</span>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
