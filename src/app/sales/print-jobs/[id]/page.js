"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  AlertTriangle,
  Clock,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Printer,
  RotateCcw,
  Server,
  Usb,
  Wifi,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { useSocket } from "@/components/providers/SocketProvider";
import CustomerReceipt from "@/components/receipts/CustomerReceipt";
import KitchenOrderTicket from "@/components/receipts/KitchenOrderTicket";
import BarReceipt from "@/components/receipts/BarReceipt";
import StaffPerformanceReceipt from "@/components/receipts/StaffPerformanceReceipt";
import GiftCardReceipt from "@/components/receipts/GiftCardReceipt";
import { joinTableNumbers } from "@/utils/orderDisplay";
import {
  formatDateShortInRestaurantTz,
  formatTimeWithSecondsInRestaurantTz,
} from "@/lib/restaurantTime";
import {
  getItemLineTotal,
  getReceiptModifierLines,
  groupOrderItemsForDisplay,
} from "@/utils/productChoices";
import {
  filterItemsBySeat,
  filterItemsBySeats,
  filterItemsBySplitRefs,
  formatMergedSeatLabel,
  formatSeatLabel,
  proportionalOrderTotalsForItems,
  resolveSplitReceiptItemFilter,
  resolveSplitReceiptSeatFilter,
} from "@/lib/orders/seatHelpers";

function printJobSeatLabel(metadata, seatFilter) {
  if (seatFilter?.filter) {
    if (
      Array.isArray(seatFilter.seatNumbers) &&
      seatFilter.seatNumbers.length > 1
    ) {
      return formatMergedSeatLabel(seatFilter.seatNumbers);
    }
    // Shared table-bucket slips already show the table number — skip "Table" seat.
    if (seatFilter.seatNumber == null) return null;
    return formatSeatLabel(seatFilter.seatNumber);
  }
  if (metadata?.filterReceiptBySeat || metadata?.splitSeatNumber != null) {
    if (
      Array.isArray(metadata.splitSeatNumbers) &&
      metadata.splitSeatNumbers.length > 1
    ) {
      return formatMergedSeatLabel(metadata.splitSeatNumbers);
    }
    if (metadata.splitSeatNumber == null && metadata.filterReceiptBySeat) {
      return null;
    }
    if (metadata.splitSeatNumber == null) return null;
    return formatSeatLabel(metadata.splitSeatNumber);
  }
  return null;
}

const STATUS_STYLES = {
  QUEUED: "bg-amber-100 text-amber-800 border-amber-200",
  PRINTING: "bg-secondary-soft text-blue-800 border-secondary/35",
  PRINTED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  FAILED: "bg-destructive-soft text-red-800 border-destructive/35",
  CANCELLED: "bg-surface-muted text-muted-foreground border-border",
};

const PRINT_TYPE_LABELS = {
  RECEIPT: "Customer Receipt",
  KOT: "Kitchen Order Ticket (KOT)",
  BAR_RECEIPT: "Bar / Counter Receipt",
  STAFF_PERFORMANCE: "Staff Performance Report",
  GIFT_CARD_RECEIPT: "Gift Card Receipt",
};

function printerTargetLabel(target) {
  if (target === "KITCHEN") return "Kitchen";
  if (target === "COUNTER") return "Counter / Bar";
  return "Front / Receipt";
}

function employeeLabel(emp) {
  if (!emp) return "—";
  return (
    emp.name ||
    [emp.firstName, emp.lastName].filter(Boolean).join(" ") ||
    "—"
  );
}

export default function PrintJobDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const { socket } = useSocket();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Print Again confirmation modal
  const [showReprintConfirm, setShowReprintConfirm] = useState(false);
  const [reprinting, setReprinting] = useState(false);
  const activeReprintRef = useRef(false);

  const fetchJob = useCallback(async () => {
    try {
      const res = await fetch(`/api/sales/print-jobs/${id}`);
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      } else {
        toast.error(json.message || "Failed to load print job");
      }
    } catch {
      toast.error("Failed to load print job");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) {
        await fetchJob();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchJob]);

  // Socket updates
  useEffect(() => {
    if (!socket) return;
    const onUpdated = (payload) => {
      if (String(payload?.printJobId) === String(id)) {
        fetchJob();
      }
    };
    socket.on("PRINT_JOB_UPDATED", onUpdated);
    return () => socket.off("PRINT_JOB_UPDATED", onUpdated);
  }, [socket, id, fetchJob]);

  const copyToClipboard = (text, label) => {
    navigator.clipboard?.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  // Requeue FAILED print job
  const handleRetry = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/sales/print-jobs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Retry failed");
      }
      toast.success("Print job requeued.");
      await fetchJob();
    } catch (err) {
      toast.error(err.message || "Action failed");
    } finally {
      setBusy(false);
    }
  };

  // Print Again (creates a new PrintJob)
  const handleConfirmPrintAgain = async () => {
    if (!data?.job || reprinting || activeReprintRef.current) return;
    activeReprintRef.current = true;
    setReprinting(true);

    const idempotencyKey = `reprint:${data.job._id}:${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      const res = await fetch(`/api/sales/print-jobs/${id}/reprint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to print again");
      }
      toast.success("Print job queued.");
      setShowReprintConfirm(false);

      const newJobId = json.data?.job?._id;
      if (newJobId) {
        router.push(`/sales/print-jobs/${newJobId}`);
      } else {
        await fetchJob();
      }
    } catch (err) {
      toast.error(err.message || "Failed to print again");
    } finally {
      setReprinting(false);
      activeReprintRef.current = false;
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!data?.job) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        <p className="text-sm">Print job not found.</p>
        <div className="mt-4">
          <Button variant="outline" size="sm" onClick={() => router.push("/sales/print-jobs")}>
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Back to Print Jobs
          </Button>
        </div>
      </div>
    );
  }

  const { job, order, restaurant, guestCount, serverName, kotItems } = data;
  const isKot = job.printType === "KOT";
  const isBar = job.printType === "BAR_RECEIPT";
  const isStaffPerformance = job.printType === "STAFF_PERFORMANCE";
  const isGiftCardReceipt = job.printType === "GIFT_CARD_RECEIPT";
  const staffSummary = isStaffPerformance ? job.metadata?.summary || null : null;
  const ticketItems =
    kotItems?.length
      ? kotItems
      : job.metadata?.barItems || job.metadata?.kotItems || [];

  const isReprint = Boolean(job.parentPrintJobId || (job.attemptCount || 0) > 1 || job.metadata?.isReprint);
  // Prefer live Order number — metadata goes stale after business-day renumber.
  const orderNumber = order?.orderNumber || job.metadata?.orderNumber || "—";
  const printer = job.printerId;
  const seatFilter = resolveSplitReceiptSeatFilter(job.metadata, order);
  const itemFilter = resolveSplitReceiptItemFilter(job.metadata, order);
  const seatLabel = printJobSeatLabel(job.metadata, seatFilter);
  const tableNoDisplay = job.metadata?.tableNo
    ? joinTableNumbers([job.metadata.tableNo])
    : order?.tableNo
      ? joinTableNumbers([order.tableNo])
      : null;
  const summaryItems =
    order && itemFilter.filter
      ? filterItemsBySplitRefs(order.items || [], itemFilter.itemRefs)
      : order && seatFilter.filter
        ? Array.isArray(seatFilter.seatNumbers) && seatFilter.seatNumbers.length > 1
          ? filterItemsBySeats(order.items || [], seatFilter.seatNumbers)
          : filterItemsBySeat(order.items || [], seatFilter.seatNumber)
        : order?.items;
  const seatScopedTotals =
    order && (itemFilter.filter || seatFilter.filter) && job.metadata?.isSplitReceipt
      ? proportionalOrderTotalsForItems(order, summaryItems || [])
      : null;
  const summaryOrder =
    order && seatScopedTotals
      ? {
          ...order,
          items: summaryItems,
          subTotal: seatScopedTotals.subTotal,
          taxTotal: seatScopedTotals.taxTotal,
          discountTotal: seatScopedTotals.discountTotal,
          serviceChargeTotal: seatScopedTotals.serviceChargeTotal,
          totalAmount:
            Number(job.metadata?.splitAmount) ||
            seatScopedTotals.totalAmount ||
            order.totalAmount,
          taxBreakdown: seatScopedTotals.taxBreakdown,
        }
      : order && (itemFilter.filter || seatFilter.filter)
        ? { ...order, items: summaryItems }
        : order;

  return (
    <div className="min-h-[calc(100vh-8rem)] bg-surface-muted p-4">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Navigation & Header */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground -ml-2"
              onClick={() => router.push("/sales/print-jobs")}
            >
              <ArrowLeft className="w-4 h-4 mr-1" />
              Print Jobs
            </Button>
            <div className="h-4 w-px bg-zinc-300" />
            <span className="text-xs text-muted-foreground">
              Job <span className="font-mono text-foreground">#{String(job._id).slice(-6)}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              className={`${STATUS_STYLES[job.status] || STATUS_STYLES.QUEUED} text-xs font-semibold border`}
            >
              {job.status}
            </Badge>

            {isReprint && (
              <Badge
                variant="outline"
                className="text-xs border-primary/35 text-primary bg-primary-soft font-medium"
              >
                Reprint
              </Badge>
            )}
          </div>
        </div>

        {/* Reprint Parent Notice */}
        {job.parentPrintJobId && (
          <div className="bg-primary-soft border border-primary/35 rounded-lg p-3 text-xs text-primary flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-primary shrink-0" />
              <span>
                This print job is a reprint of original job{" "}
                <span className="font-mono font-semibold">
                  #{typeof job.parentPrintJobId === "object" ? String(job.parentPrintJobId._id).slice(-6) : String(job.parentPrintJobId).slice(-6)}
                </span>
                .
              </span>
            </div>
            <Button asChild variant="outline" size="sm" className="h-7 text-xs bg-surface text-primary border-primary/35">
              <Link href={`/sales/print-jobs/${typeof job.parentPrintJobId === "object" ? job.parentPrintJobId._id : job.parentPrintJobId}`}>
                View Original
                <ExternalLink className="w-3 h-3 ml-1" />
              </Link>
            </Button>
          </div>
        )}

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Details & Actions & Order Summary */}
          <div className="lg:col-span-6 space-y-4">
            {/* Job Information Card */}
            <div className="bg-surface border border-border rounded-xl p-4 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h2 className="font-semibold text-foreground text-sm flex items-center gap-2">
                  <Printer className="w-4 h-4 text-primary" />
                  Print Job Information
                </h2>
                <button
                  type="button"
                  onClick={() => copyToClipboard(String(job._id), "Job ID")}
                  className="text-[11px] text-muted-foreground hover:text-muted-foreground flex items-center gap-1 font-mono"
                  title="Copy full Job ID"
                >
                  <Copy className="w-3 h-3" />
                  {String(job._id).slice(-8)}
                </button>
              </div>

              <dl className="text-xs space-y-2.5 text-muted-foreground">
                {isStaffPerformance ? (
                  <>
                    <div className="flex justify-between items-center">
                      <dt className="text-muted-foreground">Employee</dt>
                      <dd className="font-semibold text-foreground">
                        {job.metadata?.employeeName || employeeLabel(job.requestedBy) || "—"}
                      </dd>
                    </div>
                    {job.metadata?.date && (
                      <div className="flex justify-between items-center">
                        <dt className="text-muted-foreground">Report Date</dt>
                        <dd className="font-medium text-foreground">{job.metadata.date}</dd>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex justify-between items-center">
                    <dt className="text-muted-foreground">Order Number</dt>
                    <dd className="font-semibold text-foreground">#{orderNumber}</dd>
                  </div>
                )}

                {(job.metadata?.isSplitReceipt || seatFilter.filter) && (
                  <div className="flex justify-between items-start gap-3">
                    <dt className="text-muted-foreground shrink-0">Split Slip</dt>
                    <dd className="font-medium text-foreground text-right">
                      {job.metadata?.splitIndex && job.metadata?.splitTotal
                        ? `${job.metadata.splitIndex}/${job.metadata.splitTotal}`
                        : job.metadata?.isSplitReceipt && job.metadata?.splitName
                          ? job.metadata.splitName
                          : seatFilter.seatNumber != null
                            ? `Seat ${seatFilter.seatNumber}`
                            : "Split Bill"}
                      {job.metadata?.splitIndex && job.metadata?.splitTotal && job.metadata?.splitName
                        ? ` · ${job.metadata.splitName}`
                        : seatFilter.filter && !job.metadata?.splitName
                          ? seatFilter.seatNumber != null
                            ? ` · Seat ${seatFilter.seatNumber}`
                            : " · Table"
                          : ""}
                      {job.metadata.splitAmount != null && (
                        <span className="block text-[11px] text-muted-foreground font-normal">
                          ${(Number(job.metadata.splitAmount) || 0).toFixed(2)}
                          {job.metadata.splitMethod
                            ? ` · ${job.metadata.splitMethod}`
                            : ""}
                        </span>
                      )}
                    </dd>
                  </div>
                )}

                <div className="flex justify-between items-center">
                  <dt className="text-muted-foreground">Print Type</dt>
                  <dd className="font-medium text-foreground">
                    {job.metadata?.isSplitReceipt
                      ? job.metadata.splitIndex && job.metadata.splitTotal
                        ? `Split Receipt (${job.metadata.splitIndex}/${job.metadata.splitTotal})`
                        : "Split Receipt"
                      : PRINT_TYPE_LABELS[job.printType] || job.printType}
                  </dd>
                </div>

                <div className="flex justify-between items-center">
                  <dt className="text-muted-foreground">Target Station</dt>
                  <dd className="font-medium text-foreground">
                    {printerTargetLabel(job.printerTarget)}
                  </dd>
                </div>

                <div className="flex justify-between items-center">
                  <dt className="text-muted-foreground">Configured Printer</dt>
                  <dd className="font-medium text-foreground text-right">
                    {printer?.name ? (
                      <div>
                        <span>{printer.name}</span>
                        {printer.location && (
                          <span className="text-[11px] text-muted-foreground block font-normal">
                            ({printer.location})
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">Target Default</span>
                    )}
                  </dd>
                </div>

                {printer?.connectionType && (
                  <div className="flex justify-between items-center">
                    <dt className="text-muted-foreground flex items-center gap-1">
                      {printer.connectionType === "USB" ? (
                        <Usb className="w-3.5 h-3.5 text-muted-foreground" />
                      ) : (
                        <Wifi className="w-3.5 h-3.5 text-muted-foreground" />
                      )}
                      Connection
                    </dt>
                    <dd className="font-mono text-[11px] text-foreground">
                      {printer.connectionType}
                      {printer.systemPrinterName && ` (${printer.systemPrinterName})`}
                      {printer.host && ` (${printer.host}:${printer.port || 9100})`}
                    </dd>
                  </div>
                )}

                <div className="flex justify-between items-center">
                  <dt className="text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-muted-foreground" />
                    Created At
                  </dt>
                  <dd className="text-foreground">
                    {`${formatDateShortInRestaurantTz(job.createdAt)}, ${formatTimeWithSecondsInRestaurantTz(job.createdAt)}`}
                  </dd>
                </div>

                {job.startedAt && (
                  <div className="flex justify-between items-center">
                    <dt className="text-muted-foreground">Started At</dt>
                    <dd className="text-foreground">
                      {formatTimeWithSecondsInRestaurantTz(job.startedAt)}
                    </dd>
                  </div>
                )}

                {job.printedAt && (
                  <div className="flex justify-between items-center">
                    <dt className="text-muted-foreground">Printed At</dt>
                    <dd className="font-medium text-emerald-700">
                      {`${formatDateShortInRestaurantTz(job.printedAt)}, ${formatTimeWithSecondsInRestaurantTz(job.printedAt)}`}
                    </dd>
                  </div>
                )}

                <div className="flex justify-between items-center">
                  <dt className="text-muted-foreground">Print Attempts</dt>
                  <dd className="font-mono font-medium text-foreground">
                    {job.attemptCount || 0}
                  </dd>
                </div>

                <div className="flex justify-between items-center">
                  <dt className="text-muted-foreground">Requested By</dt>
                  <dd className="text-foreground">
                    {employeeLabel(job.requestedBy) || serverName || "—"}
                  </dd>
                </div>

                {(tableNoDisplay || seatLabel) && (
                  <div className="flex justify-between items-center gap-3">
                    <dt className="text-muted-foreground shrink-0">
                      {seatLabel ? "Table / Seat" : "Table"}
                    </dt>
                    <dd className="text-right">
                      <span className="inline-flex max-w-full flex-wrap items-center justify-end gap-1 rounded-md border border-sky-200 bg-secondary-soft px-2 py-0.5 text-xs font-bold text-sky-900">
                        {tableNoDisplay ? (
                          <span>Table {tableNoDisplay}</span>
                        ) : null}
                        {tableNoDisplay && seatLabel ? (
                          <span className="font-semibold text-sky-400">·</span>
                        ) : null}
                        {seatLabel ? <span>{seatLabel}</span> : null}
                      </span>
                      {job.metadata?.floorName ? (
                        <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                          {job.metadata.floorName}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Error Callout if Failed */}
              {job.errorMessage && (
                <div className="flex items-start gap-2 bg-destructive-soft border border-destructive/35 rounded-lg p-2.5 text-xs text-destructive">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-destructive mt-0.5" />
                  <div>
                    <span className="font-semibold block">Print Error:</span>
                    <span>{job.errorMessage}</span>
                  </div>
                </div>
              )}

              {/* Primary Action Buttons */}
              <div className="pt-2 flex flex-col sm:flex-row gap-2">
                <Button
                  className="flex-1 bg-primary hover:bg-primary-hover text-white font-medium"
                  disabled={busy || reprinting}
                  onClick={() => setShowReprintConfirm(true)}
                >
                  <Printer className="w-4 h-4 mr-2" />
                  Print Again
                </Button>

                {job.status === "FAILED" && (
                  <Button
                    variant="outline"
                    className="text-destructive border-destructive/35 hover:bg-destructive-soft"
                    disabled={busy || reprinting}
                    onClick={handleRetry}
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                      <RotateCcw className="w-4 h-4 mr-2" />
                    )}
                    Retry
                  </Button>
                )}
              </div>
            </div>

            {/* Related Staff Performance Summary Card */}
            {isStaffPerformance && staffSummary && (
              <div className="bg-surface border border-border rounded-xl p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <h3 className="font-semibold text-foreground text-sm">
                    Performance Summary
                    {job.metadata?.employeeName ? ` (${job.metadata.employeeName})` : ""}
                  </h3>
                  {job.metadata?.date && (
                    <Badge variant="outline" className="text-[10px] text-muted-foreground">
                      {job.metadata.date}
                    </Badge>
                  )}
                </div>

                {staffSummary.pay && (
                  <div className="space-y-1 text-xs text-muted-foreground">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Attendance &amp; Pay
                    </p>
                    <div className="flex justify-between">
                      <span>Hours Worked</span>
                      <span className="font-medium text-foreground">
                        {staffSummary.pay.hours ?? 0} hrs (Reg {staffSummary.pay.regularHours ?? 0} / OT{" "}
                        {staffSummary.pay.overtimeHours ?? 0})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Hourly Rate</span>
                      <span>${(Number(staffSummary.pay.hourlyRate) || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Labor Pay</span>
                      <span>${(Number(staffSummary.pay.laborPay) || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Tips Earned</span>
                      <span>${(Number(staffSummary.pay.earnedTips) || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-foreground border-t border-border pt-1 text-sm">
                      <span>Total Due</span>
                      <span>${(Number(staffSummary.pay.totalPayDueToday) || 0).toFixed(2)}</span>
                    </div>
                  </div>
                )}

                {staffSummary.salesSummary && (
                  <div className="space-y-1 text-xs text-muted-foreground border-t border-border pt-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Sales Summary
                    </p>
                    <div className="flex justify-between">
                      <span>Completed Orders</span>
                      <span className="font-medium text-foreground">
                        {staffSummary.salesSummary.completedOrders ?? 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Tables Served</span>
                      <span className="font-medium text-foreground">
                        {staffSummary.salesSummary.tablesServed ?? 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Sales</span>
                      <span>${(Number(staffSummary.salesSummary.sales) || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Discounts</span>
                      <span>${(Number(staffSummary.salesSummary.discounts) || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Tax</span>
                      <span>${(Number(staffSummary.salesSummary.tax) || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Collected Tips</span>
                      <span>${(Number(staffSummary.salesSummary.collectedTips) || 0).toFixed(2)}</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Related Order Summary Card */}
            {order && (
              <div className="bg-surface border border-border rounded-xl p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <h3 className="font-semibold text-foreground text-sm">
                    Order Summary (#{order.orderNumber})
                  </h3>
                  <Badge variant="outline" className="text-[10px] text-muted-foreground">
                    {order.paymentStatus || order.status || "Completed"}
                  </Badge>
                </div>

                {/* Items summary */}
                <div className="space-y-2 text-xs">
                  {summaryItems && summaryItems.length > 0 ? (
                    <div className="divide-y divide-border max-h-screen overflow-y-auto pr-1">
                      {groupOrderItemsForDisplay(summaryItems).map((entry, entryIdx) => {
                        if (entry.type === "group") {
                          const groupTotal = [
                            ...entry.mainItems,
                            ...entry.extraItems,
                          ].reduce((sum, it) => sum + getItemLineTotal(it), 0);
                          const mainSectionIds = new Set(
                            entry.mainItems
                              .map((m) => m.groupSectionId)
                              .filter(Boolean),
                          );
                          const extrasBySection = new Map();
                          const unlinkedExtras = [];
                          for (const ex of entry.extraItems) {
                            const secId = ex.groupSectionId;
                            if (secId && mainSectionIds.has(secId)) {
                              if (!extrasBySection.has(secId))
                                extrasBySection.set(secId, []);
                              extrasBySection.get(secId).push(ex);
                            } else {
                              unlinkedExtras.push(ex);
                            }
                          }
                          return (
                            <div key={entry.key || `grp-${entryIdx}`} className="py-2 space-y-1.5">
                              <div className="flex justify-between items-start gap-2 font-semibold text-foreground">
                                <span>
                                  {entry.displayCode ? `${entry.displayCode} ` : ""}
                                  {entry.displayName}
                                </span>
                                <span className="font-mono shrink-0">
                                  ${groupTotal.toFixed(2)}
                                </span>
                              </div>
                              <div className="pl-2.5 space-y-2 border-l-2 border-border">
                                {entry.mainItems.map((it, mIdx) => {
                                  const modLines = getReceiptModifierLines(it, {
                                    includeSubOptions: true,
                                    includeDressingOptions: true,
                                  });
                                  const linked = it.groupSectionId
                                    ? extrasBySection.get(it.groupSectionId) || []
                                    : [];
                                  const secTotal =
                                    getItemLineTotal(it) +
                                    linked.reduce(
                                      (sum, ex) => sum + getItemLineTotal(ex),
                                      0,
                                    );
                                  return (
                                    <div
                                      key={it.cartId || `m-${mIdx}`}
                                      className={
                                        mIdx > 0
                                          ? "pt-1.5 border-t border-dashed border-border"
                                          : ""
                                      }
                                    >
                                      <div className="flex justify-between items-start gap-2 font-medium text-foreground">
                                        <span>
                                          {it.qty}×{" "}
                                          {it.size && it.size !== "Standard"
                                            ? it.size
                                            : it.name || it.productName || "Item"}
                                        </span>
                                        <span className="font-mono shrink-0">
                                          ${secTotal.toFixed(2)}
                                        </span>
                                      </div>
                                      {modLines.length > 0 && (
                                        <div className="pl-2 mt-0.5 space-y-0.5 text-[11px] text-muted-foreground">
                                          {modLines.map((line, lIdx) => (
                                            <div key={`${line.kind}-${lIdx}`}>
                                              {line.text}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                      {linked.length > 0 && (
                                        <div className="pl-2 mt-1 space-y-0.5">
                                          <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                            Addons:
                                          </div>
                                          {linked.map((ex, exIdx) => (
                                            <div
                                              key={ex.cartId || `lex-${exIdx}`}
                                              className="flex justify-between gap-2 text-[11px] text-foreground"
                                            >
                                              <span>
                                                + {ex.qty}×{" "}
                                                {ex.name || ex.productName || "Extra"}
                                              </span>
                                              <span className="font-mono text-muted-foreground shrink-0">
                                                +${getItemLineTotal(ex).toFixed(2)}
                                              </span>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                                {unlinkedExtras.length > 0 && (
                                  <div className="pt-1.5 border-t border-dashed border-border space-y-0.5">
                                    {unlinkedExtras.map((ex, eIdx) => (
                                      <div
                                        key={ex.cartId || `uex-${eIdx}`}
                                        className="flex justify-between gap-2 text-[11px] text-foreground"
                                      >
                                        <span>
                                          + {ex.qty}×{" "}
                                          {ex.name || ex.productName || "Extra"}
                                        </span>
                                        <span className="font-mono text-muted-foreground shrink-0">
                                          +${getItemLineTotal(ex).toFixed(2)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        }
                        const item = entry.item;
                        const idx = entry.idx ?? entryIdx;
                        return (
                          <div key={item.cartId || idx} className="py-1.5 flex justify-between items-start gap-2">
                            <div>
                              <span className="font-medium text-foreground">
                                {item.qty}x {item.name}
                              </span>
                              {item.size && item.size !== "Standard" && (
                                <span className="text-muted-foreground ml-1">({item.size})</span>
                              )}
                              {item.preparationStyle && (
                                <span className="text-muted-foreground block text-[11px]">
                                  Style: {item.preparationStyle}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-foreground">
                              ${getItemLineTotal(item).toFixed(2)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : ticketItems.length > 0 ? (
                    <div className="divide-y divide-border max-h-64 overflow-y-auto pr-1">
                      {groupOrderItemsForDisplay(ticketItems).map((entry, entryIdx) => {
                        if (entry.type === "group") {
                          const mainSectionIds = new Set(
                            entry.mainItems
                              .map((m) => m.groupSectionId)
                              .filter(Boolean),
                          );
                          const extrasBySection = new Map();
                          const unlinkedExtras = [];
                          for (const ex of entry.extraItems) {
                            const secId = ex.groupSectionId;
                            if (secId && mainSectionIds.has(secId)) {
                              if (!extrasBySection.has(secId))
                                extrasBySection.set(secId, []);
                              extrasBySection.get(secId).push(ex);
                            } else {
                              unlinkedExtras.push(ex);
                            }
                          }
                          return (
                            <div key={entry.key || `tgrp-${entryIdx}`} className="py-2 space-y-1.5">
                              <div className="font-semibold text-foreground">
                                {entry.displayCode ? `${entry.displayCode} ` : ""}
                                {entry.displayName}
                              </div>
                              <div className="pl-2.5 space-y-2 border-l-2 border-border">
                                {entry.mainItems.map((it, mIdx) => {
                                  const modLines = getReceiptModifierLines(it, {
                                    includeSubOptions: true,
                                    includeDressingOptions: true,
                                  });
                                  const linked = it.groupSectionId
                                    ? extrasBySection.get(it.groupSectionId) || []
                                    : [];
                                  return (
                                    <div
                                      key={it.cartId || `tm-${mIdx}`}
                                      className={
                                        mIdx > 0
                                          ? "pt-1.5 border-t border-dashed border-border"
                                          : ""
                                      }
                                    >
                                      <div className="font-medium text-foreground">
                                        {it.qty || 1}×{" "}
                                        {it.size && it.size !== "Standard"
                                          ? it.size
                                          : it.name || it.productName || "Item"}
                                      </div>
                                      {modLines.length > 0 && (
                                        <div className="pl-2 mt-0.5 space-y-0.5 text-[11px] text-muted-foreground">
                                          {modLines.map((line, lIdx) => (
                                            <div key={`${line.kind}-${lIdx}`}>
                                              {line.text}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                      {linked.length > 0 && (
                                        <div className="pl-2 mt-1 space-y-0.5">
                                          <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                            Addons:
                                          </div>
                                          {linked.map((ex, exIdx) => (
                                            <div
                                              key={ex.cartId || `tlex-${exIdx}`}
                                              className="text-[11px] text-foreground"
                                            >
                                              + {ex.qty || 1}×{" "}
                                              {ex.name || ex.productName || "Extra"}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                                {unlinkedExtras.length > 0 && (
                                  <div className="pt-1.5 border-t border-dashed border-border space-y-0.5">
                                    {unlinkedExtras.map((ex, eIdx) => (
                                      <div
                                        key={ex.cartId || `tuex-${eIdx}`}
                                        className="text-[11px] text-foreground"
                                      >
                                        + {ex.qty || 1}×{" "}
                                        {ex.name || ex.productName || "Extra"}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        }
                        const item = entry.item;
                        const idx = entry.idx ?? entryIdx;
                        return (
                          <div key={item.cartId || idx} className="py-1.5 flex justify-between items-start gap-2">
                            <span className="font-medium text-foreground">
                              {item.qty || 1}x {item.name}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-muted-foreground italic">No item list stored.</div>
                  )}
                </div>

                {/* Financial breakdown */}
                {(summaryOrder?.totalAmount ?? order?.totalAmount) != null &&
                  (() => {
                  const fin = summaryOrder || order;
                  const discountPct =
                    fin.discountPercent != null
                      ? Number(fin.discountPercent)
                      : fin.subTotal > 0 && fin.discountTotal > 0
                        ? Math.round(
                            (fin.discountTotal / fin.subTotal) * 1000,
                          ) / 10
                        : null;
                  const discountLabel =
                    discountPct != null && discountPct > 0
                      ? `Discount (${discountPct}%)`
                      : fin.discountTotal > 0
                        ? `Discount ($${fin.discountTotal.toFixed(2)})`
                        : "Discount";

                  const totalHstRate = (() => {
                    const breakdownRatesSum = (fin.taxBreakdown || []).reduce(
                      (sum, t) => sum + (Number(t.rate) || 0),
                      0,
                    );
                    if (breakdownRatesSum > 0)
                      return Math.round(breakdownRatesSum * 10) / 10;
                    const taxableBase = Math.max(
                      0,
                      (fin.subTotal || 0) - (fin.discountTotal || 0),
                    );
                    if (taxableBase > 0 && (fin.taxTotal || 0) > 0) {
                      return (
                        Math.round(
                          ((fin.taxTotal || 0) / taxableBase) * 1000,
                        ) / 10
                      );
                    }
                    if (
                      (fin.subTotal || 0) > 0 &&
                      (fin.taxTotal || 0) > 0
                    ) {
                      return (
                        Math.round(
                          ((fin.taxTotal || 0) / (fin.subTotal || 0)) * 1000,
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
                    <div className="border-t border-border pt-2 text-xs space-y-1 text-muted-foreground">
                      <div className="flex justify-between">
                        <span>Subtotal</span>
                        <span>${(fin.subTotal || 0).toFixed(2)}</span>
                      </div>
                      {fin.discountTotal > 0 && (
                        <>
                          <div className="flex justify-between text-emerald-700">
                            <span>{discountLabel}</span>
                            <span>-${fin.discountTotal.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between text-muted-foreground">
                            <span>Net Subtotal</span>
                            <span>
                              $
                              {Math.max(
                                0,
                                (fin.subTotal || 0) -
                                  (fin.discountTotal || 0),
                              ).toFixed(2)}
                            </span>
                          </div>
                        </>
                      )}
                      {(fin.taxTotal > 0 ||
                        (fin.discountTotal > 0 && totalHstRate > 0)) && (
                        <div className="flex justify-between font-medium text-foreground">
                          <span>{hstLabel}</span>
                          <span>${(fin.taxTotal || 0).toFixed(2)}</span>
                        </div>
                      )}
                      {fin.serviceChargeTotal > 0 && (
                        <div className="flex justify-between">
                          <span>
                            {fin.serviceChargeName || "Service Charge"}
                          </span>
                          <span>
                            ${Number(fin.serviceChargeTotal).toFixed(2)}
                          </span>
                        </div>
                      )}
                      {fin.tipAmount > 0 && (
                        <>
                          <div className="flex justify-between">
                            <span>Order Total</span>
                            <span>${(fin.totalAmount || 0).toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>
                              Tip{" "}
                              {fin.tipMethod ? `(${fin.tipMethod})` : ""}
                            </span>
                            <span>${fin.tipAmount.toFixed(2)}</span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between font-bold text-foreground border-t border-border pt-1 text-sm">
                        <span>Grand Total</span>
                        <span>
                          $
                          {(
                            (fin.totalAmount || 0) + (fin.tipAmount || 0)
                          ).toFixed(2)}
                        </span>
                      </div>
                      {order.paymentMethod && (
                        <div className="flex justify-between text-[11px] text-muted-foreground pt-0.5">
                          <span>Payment Method</span>
                          <span>{order.paymentMethod}</span>
                        </div>
                      )}
                      {Array.isArray(order.paymentSplits) &&
                        order.paymentSplits.length > 0 && (
                          <div className="pt-2 space-y-1 border-t border-border mt-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                              Payment Splits
                            </p>
                            {order.paymentSplits.map((split, idx) => (
                              <div
                                key={`${split.name}-${idx}`}
                                className="flex justify-between text-[11px] text-foreground"
                              >
                                <span>
                                  {split.name}
                                  {split.method
                                    ? ` · ${
                                        split.cardType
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
            )}
          </div>

          {/* Right Column: Print Preview */}
          <div className="lg:col-span-6 flex flex-col items-center">
            <div className="w-full max-w-md space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-muted-foreground" />
                  Print Preview
                </span>
                <span className="text-[11px] font-mono text-muted-foreground">
                  80mm Thermal
                </span>
              </div>

              {/* Thermal Receipt Sheet */}
              <div className="bg-surface border border-border rounded-sm shadow-md overflow-hidden p-1 flex justify-center">
                <div style={{ width: "80mm" }} className="bg-surface">
                  {isGiftCardReceipt ? (
                    <GiftCardReceipt
                      giftcard={job.metadata || {}}
                      restaurantDetails={
                        restaurant || job.metadata?.restaurantDetails || null
                      }
                      issuedBy={serverName || job.metadata?.issuedBy || ""}
                      isReprint={isReprint}
                      printedAt={job.createdAt}
                    />
                  ) : isStaffPerformance ? (
                    <StaffPerformanceReceipt
                      metadata={job.metadata || null}
                      restaurantName={
                        job.metadata?.restaurantName || restaurant?.name
                      }
                      isReprint={isReprint}
                    />
                  ) : isKot ? (
                    <KitchenOrderTicket
                      order={order || { orderNumber }}
                      kotItems={ticketItems}
                      restaurantName={
                        job.metadata?.restaurantName || restaurant?.name
                      }
                      serverName={serverName || job.metadata?.serverName}
                      guestCount={guestCount ?? job.metadata?.guestCount}
                      specialNote={job.metadata?.specialNote}
                      isReprint={isReprint}
                    />
                  ) : isBar ? (
                    <BarReceipt
                      order={
                        order || {
                          orderNumber,
                          tableNo: job.metadata?.tableNo,
                          guestName: job.metadata?.guestName,
                          partyName: job.metadata?.partyName,
                        }
                      }
                      barItems={ticketItems}
                      restaurantName={
                        job.metadata?.restaurantName || restaurant?.name
                      }
                      serverName={serverName || job.metadata?.serverName}
                      guestCount={guestCount ?? job.metadata?.guestCount}
                      specialNote={job.metadata?.specialNote}
                      isReprint={isReprint}
                    />
                  ) : (
                    <CustomerReceipt
                      order={order}
                      taxBreakdown={order?.taxBreakdown}
                      restaurantDetails={restaurant}
                      serverName={serverName || job.metadata?.serverName}
                      guestCount={guestCount ?? job.metadata?.guestCount}
                      isReprint={isReprint}
                      jobMetadata={job.metadata || null}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Print Again Confirmation Dialog */}
      <AlertDialog
        open={showReprintConfirm}
        onOpenChange={(open) => !open && !reprinting && setShowReprintConfirm(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-foreground">
              <Printer className="w-5 h-5 text-foreground" />
              Print this ticket again?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-muted-foreground text-sm space-y-2 pt-2">
                <p>
                  A new print job will be queued for this order. The original print job record will remain unchanged for audit and history.
                </p>
                <div className="bg-surface-muted border border-border rounded-lg p-3 text-xs space-y-1.5 text-foreground mt-2">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      {isStaffPerformance ? "Employee:" : "Order:"}
                    </span>
                    <span className="font-semibold text-foreground">
                      {isStaffPerformance
                        ? job.metadata?.employeeName || orderNumber
                        : `#${orderNumber}`}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Type:</span>
                    <span className="font-semibold text-foreground">
                      {PRINT_TYPE_LABELS[job.printType] || job.printType}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Target Station:</span>
                    <span className="font-semibold text-foreground">
                      {printerTargetLabel(job.printerTarget)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Original Job ID:</span>
                    <span className="font-mono text-muted-foreground text-[11px]">{String(job._id)}</span>
                  </div>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={reprinting}>Cancel</AlertDialogCancel>
            <Button
              className="bg-primary hover:bg-primary-hover text-foreground"
              disabled={reprinting}
              onClick={handleConfirmPrintAgain}
            >
              {reprinting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  Queueing...
                </>
              ) : (
                <>
                  <Printer className="w-4 h-4 mr-2" />
                  Confirm &amp; Print Again
                </>
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
