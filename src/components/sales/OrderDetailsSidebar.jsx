"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getReceiptModifierLines,
  formatReceiptModifierPriceSuffix,
  getItemBaseTotal,
  getItemChoiceTotal,
  getItemTaxTotal,
  getItemGrandTotal,
  getItemLineTotal,
  groupOrderItemsForDisplay,
} from "@/utils/productChoices";
import {
  getOrderLocationLabel,
  getOrderPartyLabel,
  getOrderTypeBadgeClass,
  getOrderTypeLabel,
  shouldShowTable,
} from "@/utils/orderDisplay";
import {
  formatSeatLabel,
  groupItemsBySeat,
  normalizeSeatNumber,
} from "@/lib/orders/seatHelpers";

function getPlacerName(order) {
  if (!order) return null;
  if (order.processedByName) return order.processedByName;
  const p = order.processedBy;
  if (p && typeof p === "object") {
    return p.name || [p.firstName, p.lastName].filter(Boolean).join(" ") || null;
  }
  return null;
}

function getOrderGrandTotal(order) {
  return (Number(order?.totalAmount) || 0) + (Number(order?.tipAmount) || 0);
}

function defaultStatusColor(status) {
  switch (String(status || "").toUpperCase()) {
    case "PAID":
    case "COMPLETED":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "PARTIAL":
      return "bg-violet-100 text-violet-700 border-violet-200";
    case "KOT":
    case "IN_KITCHEN":
    case "CONFIRMED":
      return "bg-secondary-soft text-secondary border-secondary/35";
    case "READY":
      return "bg-secondary-soft text-secondary border-sky-200";
    case "CANCELLED":
      return "bg-destructive-soft text-destructive border-destructive/35";
    case "WAIVED":
      return "bg-slate-200 text-slate-800 border-slate-300";
    default:
      return "bg-amber-100 text-amber-700 border-amber-200";
  }
}

function defaultPaymentColor(status) {
  switch (String(status || "").toUpperCase()) {
    case "PAID":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "PARTIAL":
      return "bg-amber-100 text-amber-800 border-amber-200";
    default:
      return "bg-destructive-soft text-destructive border-destructive/35";
  }
}

export default function OrderDetailsSidebar({
  order,
  open,
  loading = false,
  onClose,
  topOffsetClass = "top-0",
  statusLabel,
  statusBadgeClass,
  paymentBadgeClass,
  headerBadges = null,
  onlinePickup = null,
  actions = [],
  showBackdrop = false,
}) {
  const router = useRouter();
  const isOpen = open !== undefined ? Boolean(open) : Boolean(order);
  const orderStatusUpper = String(order?.status || "").toUpperCase();
  const paymentStatusUpper = String(order?.paymentStatus || "").toUpperCase();
  const isOnlineOrder = order?.source === "ONLINE";

  const seatGroupsForPay = groupItemsBySeat(order?.items || []);
  const hasAssignedSeats = seatGroupsForPay.some(
    (g) => normalizeSeatNumber(g.seatNumber) != null,
  );
  const canPayBySeat =
    Boolean(order?._id) &&
    hasAssignedSeats &&
    orderStatusUpper !== "WAIVED" &&
    orderStatusUpper !== "CANCELLED" &&
    orderStatusUpper !== "PAID" &&
    paymentStatusUpper !== "PAID";

  const seatNumbersLabel = seatGroupsForPay
    .map((g) => {
      const n = normalizeSeatNumber(g.seatNumber);
      return n == null ? "Table" : String(n);
    })
    .join(", ");

  const handlePayBySeat = () => {
    if (!order?._id) return;
    const rawSession = order?.tableSession;
    const sid =
      rawSession && typeof rawSession === "object"
        ? rawSession._id || rawSession.id || null
        : rawSession || null;
    const q = new URLSearchParams();
    if (sid) q.set("sessionId", String(sid));
    if (typeof window !== "undefined") {
      q.set("returnTo", window.location.pathname + window.location.search);
    }
    q.set("tab", "by_seat");
    onClose?.();
    router.push(`/sales/payment/${order._id}?${q.toString()}`);
  };

  const visibleActions = (Array.isArray(actions) ? actions : []).filter(Boolean);
  const hasCloseAction = visibleActions.some((a) => a.key === "close");
  const hasPayBySeatAction = visibleActions.some((a) => a.key === "pay-by-seat");
  const payBySeatAction =
    canPayBySeat && !hasPayBySeatAction
      ? {
          key: "pay-by-seat",
          label: `Pay by Seat (${seatNumbersLabel})`,
          icon: Users,
          onClick: handlePayBySeat,
          className:
            "h-10 rounded-xl border border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700 font-bold shadow-none",
        }
      : null;

  let allActions;
  if (hasCloseAction) {
    const closeIdx = visibleActions.findIndex((a) => a.key === "close");
    allActions = payBySeatAction
      ? [
          ...visibleActions.slice(0, closeIdx),
          payBySeatAction,
          ...visibleActions.slice(closeIdx),
        ]
      : visibleActions;
  } else {
    allActions = [
      ...visibleActions,
      ...(payBySeatAction ? [payBySeatAction] : []),
      {
        key: "close",
        label: "Close",
        onClick: onClose,
        className:
          "h-10 rounded-xl border border-zinc-500 bg-primary text-white hover:bg-primary-hover font-bold shadow-none",
      },
    ];
  }

  return (
    <>
      {showBackdrop && isOpen ? (
        <div
          className={`fixed ${topOffsetClass} inset-x-0 bottom-0 z-40 bg-black/25 backdrop-blur-[1px]`}
          onClick={onClose}
        />
      ) : null}

      <div
        className={`fixed ${topOffsetClass} bottom-0 right-0 w-full max-w-[400px] xl:max-w-[450px] bg-surface border-l border-border shadow-2xl transition-transform duration-300 z-50 flex flex-col ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {loading && !order ? (
          <div className="flex flex-1 flex-col">
            <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-surface-muted">
              <h2 className="text-lg font-bold text-foreground">Order Details</h2>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-md border border-zinc-500 bg-destructive text-white hover:bg-destructive-hover hover:text-white shrink-0"
                onClick={onClose}
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-primary" />
            </div>
          </div>
        ) : order ? (
          <>
            {/* Header */}
            <div className="p-5 border-b border-zinc-100 flex justify-between items-start bg-surface-muted shrink-0 gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <h2 className="text-xl font-bold text-foreground">
                    Order #{order.orderNumber}
                  </h2>
                  {order.isPriorDay ? (
                    <Badge
                      variant="outline"
                      className="bg-amber-50 text-amber-800 border-amber-300 text-[10px] uppercase font-bold px-2 py-0.5"
                    >
                      Previous Day
                    </Badge>
                  ) : null}
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${getOrderTypeBadgeClass(
                      order,
                    )}`}
                  >
                    {getOrderTypeLabel(order)}
                  </span>
                  <Badge
                    className={`${
                      statusBadgeClass
                        ? statusBadgeClass(order)
                        : defaultStatusColor(order.status)
                    } text-[10px] text-foreground uppercase font-bold px-2 py-0.5 border-none shadow-none`}
                  >
                    {statusLabel || order.status}
                  </Badge>
                  {headerBadges}
                </div>
                <p className="text-sm font-semibold text-zinc-800">
                  {getOrderLocationLabel(order)}
                  {getOrderPartyLabel(order) &&
                    ` · ${getOrderPartyLabel(order)}`}
                </p>
                {getPlacerName(order) ? (
                  <p className="text-xs font-bold text-foreground mt-1">
                    By {getPlacerName(order)}
                    {order.processedByRole ? ` (${order.processedByRole})` : ""}
                  </p>
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-md border border-zinc-500 bg-destructive text-white hover:bg-destructive-hover hover:text-white shrink-0"
                onClick={onClose}
              >
                <X className="w-5 h-5" />
              </Button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
              <div>
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">
                  Order Info
                </h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between gap-3 font-medium">
                    <span className="text-muted-foreground shrink-0">Order Type</span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${getOrderTypeBadgeClass(
                        order,
                      )}`}
                    >
                      {getOrderTypeLabel(order)}
                    </span>
                  </div>
                  {shouldShowTable(order) && (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-muted-foreground">Table</span>
                      <span className="text-foreground font-bold">
                        {order.tableNo}
                      </span>
                    </div>
                  )}
                  {(order.partyName || order.guestName) && (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-muted-foreground shrink-0">
                        {order.source === "STAFF" ? "Staff Member" : "Party"}
                      </span>
                      <span className="text-foreground font-bold text-right">
                        {order.partyName || order.guestName}
                      </span>
                    </div>
                  )}
                  {isOnlineOrder && order.contactNumber ? (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-muted-foreground shrink-0">Phone</span>
                      <span className="text-foreground font-bold tabular-nums text-right">
                        {order.guestCountryCode
                          ? `${order.guestCountryCode} `
                          : ""}
                        {order.contactNumber}
                      </span>
                    </div>
                  ) : null}
                  {isOnlineOrder && order.guestEmail ? (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-muted-foreground shrink-0">Email</span>
                      <span className="text-foreground font-bold text-right break-all">
                        {order.guestEmail}
                      </span>
                    </div>
                  ) : null}
                  {isOnlineOrder && onlinePickup ? (
                    <div className="flex justify-between gap-3 font-medium">
                      <span className="text-muted-foreground shrink-0">Pickup</span>
                      <span className="text-foreground font-bold text-right">
                        {onlinePickup.label}
                        {onlinePickup.date ? ` · ${onlinePickup.date}` : ""}
                      </span>
                    </div>
                  ) : null}
                  {order.source === "STAFF" && order.staffOrderReason ? (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
                      <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider block mb-1">
                        Reason
                      </span>
                      <p className="text-sm font-semibold text-indigo-900 whitespace-pre-wrap">
                        {order.staffOrderReason}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="h-px bg-zinc-200" />

              {/* Payment */}
              <div>
                <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">
                  Payment
                </h3>
                <div className="space-y-3 text-sm">
                  <div
                    className={`rounded-xl border-2 px-4 py-3 flex justify-between items-center ${
                      orderStatusUpper === "WAIVED"
                        ? "bg-slate-100 text-slate-800 border-border"
                        : paymentBadgeClass
                          ? paymentBadgeClass(order.paymentStatus)
                          : defaultPaymentColor(order.paymentStatus)
                    }`}
                  >
                    <span className="text-sm font-bold uppercase tracking-wide">
                      Status
                    </span>
                    <span className="text-md font-black uppercase tracking-tight">
                      {orderStatusUpper === "WAIVED"
                        ? "WAIVED"
                        : order.paymentStatus || "UNPAID"}
                    </span>
                  </div>
                  {orderStatusUpper === "WAIVED" && order.waiveReason && (
                    <div className="rounded-xl border border-border bg-surface-muted px-4 py-3">
                      <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                        Waive Reason
                      </span>
                      <p className="text-sm font-semibold text-slate-800 whitespace-pre-wrap">
                        {order.waiveReason}
                      </p>
                    </div>
                  )}
                  {order.paymentMethod && (
                    <div className="flex justify-between text-muted-foreground font-medium">
                      <span>Method</span>
                      <span className="text-zinc-800">
                        {order.paymentMethod}
                      </span>
                    </div>
                  )}
                  {Array.isArray(order.paymentSplits) &&
                    order.paymentSplits.length > 0 && (
                      <div className="rounded-xl border border-violet-200 bg-violet-50/60 px-3 py-2.5 space-y-1.5">
                        <span className="text-[11px] font-bold text-violet-700 uppercase tracking-wider">
                          Payment Splits
                        </span>
                        {order.paymentSplits.map((split, idx) => (
                          <div
                            key={`${split.name}-${idx}`}
                            className="flex justify-between text-sm font-semibold text-zinc-800"
                          >
                            <span className="truncate pr-2">
                              {split.name}
                              <span className="text-muted-foreground font-medium">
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
                  <div className="flex justify-between text-muted-foreground font-medium">
                    <span>Tip</span>
                    <span className="text-zinc-800">
                      ${Number(order.tipAmount || 0).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="h-px bg-zinc-200" />

              {/* Order Items grouped by Seat */}
              <div>
                <h3 className="text-sm font-bold text-foreground uppercase tracking-wider mb-4">
                  Order Items
                </h3>
                {(() => {
                  const items = order.items || [];
                  const seatGroups = groupItemsBySeat(items);
                  const hasSeatAssignments = seatGroups.some(
                    (g) => normalizeSeatNumber(g.seatNumber) != null,
                  );

                  const renderItemRow = (item, idx) => {
                    const modifierLines = getReceiptModifierLines(item, {
                      includeSubOptions: true,
                    });
                    const baseTotal = getItemBaseTotal(item);
                    const choiceTotal = getItemChoiceTotal(item);
                    const taxTotal = getItemTaxTotal(item);
                    const grandTotal = getItemGrandTotal(item);
                    return (
                      <div
                        key={item._id || item.cartId || idx}
                        className="flex justify-between items-start gap-3"
                      >
                        <div className="flex gap-3 min-w-0">
                          <span className="text-base font-black text-foreground shrink-0">
                            {item.qty}x
                          </span>
                          <div className="min-w-0">
                            <span className="text-base font-bold text-foreground block">
                              {item.productCode ? `${item.productCode} ` : ""}
                              {item.name}
                            </span>
                            {item.size && item.size !== "Standard" ? (
                              <span className="text-sm mt-1 text-foreground font-semibold block">
                                Variant: {item.size}
                              </span>
                            ) : null}
                            {modifierLines.map((line, lineIdx) => {
                              const priceSuffix =
                                formatReceiptModifierPriceSuffix(line);
                              return (
                                <span
                                  key={`${line.kind}-${lineIdx}`}
                                  className={`text-sm mt-1 font-semibold block ${
                                    line.kind === "choice-sub-option"
                                      ? "pl-6 text-secondary"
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
                                              ? "text-foreground"
                                              : "text-foreground italic"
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
                          <div className="flex justify-between gap-3 text-muted-foreground font-semibold">
                            <span>Base</span>
                            <span className="text-foreground">
                              ${baseTotal.toFixed(2)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3 text-muted-foreground font-semibold">
                            <span>Tax</span>
                            <span className="text-foreground">
                              ${taxTotal.toFixed(2)}
                            </span>
                          </div>
                          {choiceTotal > 0 ? (
                            <div className="flex justify-between gap-3 text-foreground font-semibold">
                              <span>Choices</span>
                              <span>+${choiceTotal.toFixed(2)}</span>
                            </div>
                          ) : null}
                          <div className="flex justify-between gap-3 border-t border-border pt-0.5 text-base font-bold text-foreground">
                            <span>Total</span>
                            <span>${grandTotal.toFixed(2)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  };

                  const renderGroupedItems = (list, keyPrefix = "all") => {
                    const entries = groupOrderItemsForDisplay(list, {
                      includeSeatInKey: false,
                    });
                    return entries.map((entry, entryIdx) => {
                      if (
                        entry.type === "group" &&
                        entry.mainItems.some((m) => Boolean(m.groupSectionId))
                      ) {
                        const allGroupItems = [
                          ...entry.mainItems,
                          ...entry.extraItems,
                        ];
                        const groupGrandTotal = allGroupItems.reduce(
                          (sum, it) => sum + getItemGrandTotal(it),
                          0,
                        );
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
                            if (!extrasBySection.has(secId)) {
                              extrasBySection.set(secId, []);
                            }
                            extrasBySection.get(secId).push(ex);
                          } else {
                            unlinkedExtras.push(ex);
                          }
                        }

                        return (
                          <div
                            key={entry.key || `${keyPrefix}-grp-${entryIdx}`}
                            className="rounded-xl border border-border bg-surface-muted p-3 space-y-2.5"
                          >
                            <div className="flex justify-between items-start gap-3">
                              <span className="text-base font-bold text-foreground">
                                {entry.displayCode ? `${entry.displayCode} ` : ""}
                                {entry.displayName}
                              </span>
                              <span className="shrink-0 text-base font-black tabular-nums text-foreground">
                                ${groupGrandTotal.toFixed(2)}
                              </span>
                            </div>
                            <div className="pl-3 space-y-3 border-l-2 border-border">
                              {entry.mainItems.map((it, mIdx) => {
                                const modifierLines = getReceiptModifierLines(it, {
                                  includeSubOptions: true,
                                  includeDressingOptions: true,
                                });
                                const linkedExtras = it.groupSectionId
                                  ? extrasBySection.get(it.groupSectionId) || []
                                  : [];
                                const secItems = [it, ...linkedExtras];
                                const secBase = secItems.reduce(
                                  (sum, s) => sum + getItemBaseTotal(s),
                                  0,
                                );
                                const secTax = secItems.reduce(
                                  (sum, s) => sum + getItemTaxTotal(s),
                                  0,
                                );
                                const secChoice = secItems.reduce(
                                  (sum, s) => sum + getItemChoiceTotal(s),
                                  0,
                                );
                                const secGrand = secItems.reduce(
                                  (sum, s) => sum + getItemGrandTotal(s),
                                  0,
                                );
                                return (
                                  <div
                                    key={it._id || it.cartId || `${keyPrefix}-m-${mIdx}`}
                                    className={
                                      mIdx > 0
                                        ? "pt-2.5 border-t border-dashed border-border"
                                        : ""
                                    }
                                  >
                                    <div className="flex justify-between items-start gap-3">
                                      <div className="min-w-0 flex-1">
                                        <span className="text-sm font-bold text-foreground block">
                                          {it.qty}×{" "}
                                          {it.size && it.size !== "Standard"
                                            ? it.size
                                            : it.name || it.productName || "Item"}
                                        </span>
                                        {modifierLines.map((line, lineIdx) => {
                                          const priceSuffix =
                                            formatReceiptModifierPriceSuffix(line);
                                          return (
                                            <span
                                              key={`${line.kind}-${lineIdx}`}
                                              className={`text-xs mt-0.5 font-semibold block ${
                                                line.kind === "choice-sub-option"
                                                  ? "pl-5 text-secondary"
                                                  : line.kind === "addon-choice-item" ||
                                                      line.kind === "choice-item" ||
                                                      line.kind === "custom-data-item"
                                                    ? "pl-2.5 text-sky-800"
                                                    : line.kind === "custom-data"
                                                      ? "text-violet-900"
                                                      : line.kind === "addon-choice" ||
                                                          line.kind === "choice"
                                                        ? "text-sky-900"
                                                        : line.kind === "custom-extra"
                                                          ? "text-foreground"
                                                          : "text-foreground italic"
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
                                        {linkedExtras.length > 0 ? (
                                          <div className="mt-1.5 pl-2.5 space-y-0.5">
                                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground block">
                                              Addons:
                                            </span>
                                            {linkedExtras.map((ex, exIdx) => (
                                              <div
                                                key={ex._id || ex.cartId || `lex-${exIdx}`}
                                                className="flex justify-between gap-2 text-xs font-semibold text-foreground"
                                              >
                                                <span>
                                                  + {ex.qty}×{" "}
                                                  {ex.name || ex.productName || "Extra"}
                                                </span>
                                                <span className="shrink-0 tabular-nums text-muted-foreground">
                                                  +${getItemLineTotal(ex).toFixed(2)}
                                                </span>
                                              </div>
                                            ))}
                                          </div>
                                        ) : null}
                                        {it.notes ? (
                                          <span className="text-xs mt-1 text-amber-800 font-semibold italic block">
                                            Remark: {it.notes}
                                          </span>
                                        ) : null}
                                      </div>
                                      <div className="shrink-0 text-right text-xs tabular-nums space-y-0.5 min-w-[6.5rem]">
                                        <div className="flex justify-between gap-2 text-muted-foreground font-semibold">
                                          <span>Base</span>
                                          <span className="text-foreground">
                                            ${secBase.toFixed(2)}
                                          </span>
                                        </div>
                                        <div className="flex justify-between gap-2 text-muted-foreground font-semibold">
                                          <span>Tax</span>
                                          <span className="text-foreground">
                                            ${secTax.toFixed(2)}
                                          </span>
                                        </div>
                                        {secChoice > 0 ? (
                                          <div className="flex justify-between gap-2 text-orange-600 font-semibold">
                                            <span>Choices</span>
                                            <span>+${secChoice.toFixed(2)}</span>
                                          </div>
                                        ) : null}
                                        <div className="flex justify-between gap-2 border-t border-border pt-0.5 text-sm font-bold text-foreground">
                                          <span>Total</span>
                                          <span>${secGrand.toFixed(2)}</span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                              {unlinkedExtras.length > 0 ? (
                                <div className="pt-2 border-t border-dashed border-border space-y-1">
                                  {unlinkedExtras.map((ex, eIdx) =>
                                    renderItemRow(ex, `${keyPrefix}-uex-${entryIdx}-${eIdx}`),
                                  )}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        );
                      }
                      if (entry.type === "group") {
                        return [...entry.mainItems, ...entry.extraItems].map(
                          (it, subIdx) =>
                            renderItemRow(it, `${keyPrefix}-${entryIdx}-${subIdx}`),
                        );
                      }
                      return renderItemRow(entry.item, `${keyPrefix}-${entryIdx}`);
                    });
                  };

                  if (!hasSeatAssignments) {
                    return (
                      <div className="space-y-4">
                        {renderGroupedItems(items, "all")}
                      </div>
                    );
                  }

                  return (
                    <div>
                      {seatGroups.map((group, gIdx) => (
                        <div key={group.seatNumber ?? `table-${gIdx}`}>
                          {gIdx > 0 ? <hr className="my-4 border-border" /> : null}
                          <p className="text-xs font-extrabold uppercase tracking-widest text-indigo-600 mb-2.5">
                            {formatSeatLabel(group.seatNumber)}
                          </p>
                          <div className="space-y-4">
                            {renderGroupedItems(group.items, `seat-${gIdx}`)}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {order.specialNote && (
                <>
                  <div className="h-px bg-zinc-100" />
                  <div>
                    <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">
                      Note
                    </h3>
                    <p className="text-sm text-zinc-600">
                      {isOnlineOrder && onlinePickup
                        ? onlinePickup.note || "—"
                        : order.specialNote}
                    </p>
                  </div>
                </>
              )}

              <div className="h-px bg-zinc-100" />

              {/* Totals */}
              {(() => {
                const discountPct =
                  order.discountPercent != null
                    ? Number(order.discountPercent)
                    : order.subTotal > 0 && order.discountTotal > 0
                      ? Math.round(
                          (order.discountTotal / order.subTotal) * 1000,
                        ) / 10
                      : null;
                const discountLabel =
                  discountPct != null && discountPct > 0
                    ? `Discount (${discountPct}%)`
                    : Number(order.discountTotal) > 0
                      ? `Discount ($${Number(order.discountTotal).toFixed(2)})`
                      : "Discount";

                const totalHstRate = (() => {
                  const breakdownRatesSum = (order.taxBreakdown || []).reduce(
                    (sum, t) => sum + (Number(t.rate) || 0),
                    0,
                  );
                  if (breakdownRatesSum > 0)
                    return Math.round(breakdownRatesSum * 10) / 10;
                  const taxableBase = Math.max(
                    0,
                    (order.subTotal || 0) - (order.discountTotal || 0),
                  );
                  if (taxableBase > 0 && (order.taxTotal || 0) > 0) {
                    return (
                      Math.round(((order.taxTotal || 0) / taxableBase) * 1000) /
                      10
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
                    <div className="flex justify-between text-muted-foreground font-medium">
                      <span className="text-zinc-800">Subtotal</span>
                      <span className="text-foreground">
                        ${(order.subTotal || 0).toFixed(2)}
                      </span>
                    </div>
                    {Number(order.discountTotal || 0) > 0 && (
                      <>
                        <div className="flex justify-between text-muted-foreground font-medium">
                          <span className="text-emerald-700">
                            {discountLabel}
                          </span>
                          <span className="text-emerald-700">
                            -${Number(order.discountTotal).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between text-muted-foreground font-medium">
                          <span className="text-zinc-800">Net Subtotal</span>
                          <span className="text-foreground">
                            $
                            {Math.max(
                              0,
                              (order.subTotal || 0) -
                                (order.discountTotal || 0),
                            ).toFixed(2)}
                          </span>
                        </div>
                      </>
                    )}
                    {(Number(order.taxTotal || 0) > 0 ||
                      (Number(order.discountTotal || 0) > 0 &&
                        totalHstRate > 0)) && (
                      <div className="flex justify-between text-muted-foreground font-medium">
                        <span className="text-zinc-800">{hstLabel}</span>
                        <span className="text-foreground">
                          ${(order.taxTotal || 0).toFixed(2)}
                        </span>
                      </div>
                    )}
                    {Number(order.serviceChargeTotal || 0) > 0 && (
                      <div className="flex justify-between text-muted-foreground font-medium">
                        <span className="text-zinc-800">
                          {order.serviceChargeName || "Service Charge"}
                        </span>
                        <span className="text-foreground">
                          ${Number(order.serviceChargeTotal).toFixed(2)}
                        </span>
                      </div>
                    )}
                    {Number(order.tipAmount || 0) > 0 && (
                      <>
                        <div className="flex justify-between text-muted-foreground font-medium">
                          <span className="text-zinc-800">Order Total</span>
                          <span className="text-foreground">
                            ${Number(order.totalAmount || 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between text-muted-foreground font-medium">
                          <span className="text-zinc-800">
                            Tip{order.tipMethod ? ` (${order.tipMethod})` : ""}
                          </span>
                          <span className="text-foreground">
                            ${Number(order.tipAmount || 0).toFixed(2)}
                          </span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-lg font-bold text-foreground pt-2 border-t border-border mt-2">
                      <span className="text-zinc-800">Total</span>
                      <span>${getOrderGrandTotal(order).toFixed(2)}</span>
                    </div>
                    {order.paymentMethod && (
                      <div className="flex justify-between text-xs text-muted-foreground pt-1 border-t border-zinc-100">
                        <span>Payment Method</span>
                        <span className="font-medium text-zinc-700">
                          {order.paymentMethod}
                        </span>
                      </div>
                    )}
                    {Array.isArray(order.paymentSplits) &&
                      order.paymentSplits.length > 0 && (
                        <div className="pt-2 space-y-1 border-t border-zinc-100">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-violet-700">
                            Payment Splits
                          </p>
                          {order.paymentSplits.map((split, idx) => (
                            <div
                              key={`tot-split-${idx}`}
                              className="flex justify-between text-xs text-zinc-700"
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

            {/* Footer: 2 buttons per row */}
            <div className="p-3.5 border-t border-zinc-300 shrink-0 bg-surface">
              <div className="grid grid-cols-2 gap-2">
                {allActions.map((act, idx) => {
                  const Icon = act.icon;
                  const isLastOdd =
                    allActions.length % 2 === 1 && idx === allActions.length - 1;
                  const spanClass =
                    act.fullWidth || isLastOdd ? "col-span-2" : "";
                  return (
                    <Button
                      key={act.key || idx}
                      type="button"
                      variant={act.variant || "default"}
                      onClick={act.onClick}
                      disabled={act.disabled || act.loading}
                      className={`w-full h-10 rounded-xl font-bold shadow-none gap-1.5 text-xs sm:text-sm ${
                        act.className || ""
                      } ${spanClass}`}
                    >
                      {act.loading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <>
                          {Icon ? <Icon className="w-4 h-4 shrink-0" /> : null}
                          <span className="truncate">{act.label}</span>
                        </>
                      )}
                    </Button>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
