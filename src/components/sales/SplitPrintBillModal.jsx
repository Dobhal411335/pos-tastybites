"use client";

import React, { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Printer,
  Users,
  Receipt,
  Divide,
  X,
  Plus,
  Minus,
  Layers,
  RotateCcw,
  ListChecks,
} from "lucide-react";
import { toast } from "sonner";
import {
  buildSeatSplitRows,
  computeItemSplitGroupTotals,
  formatMergedSeatLabel,
  formatSeatLabel,
  isSeatSettled,
  normalizeSeatNumber,
} from "@/lib/orders/seatHelpers";
import ItemSplitPicker, {
  getUnassignedItemUnitsCount,
} from "@/components/sales/ItemSplitPicker";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function makeEqualRows(total, count) {
  const n = Math.max(2, Math.min(12, Math.floor(Number(count) || 2)));
  const totalDue = round2(Math.max(0, Number(total) || 0));
  const base = round2(totalDue / n);
  return Array.from({ length: n }, (_, idx) => {
    const isLast = idx === n - 1;
    const prevSum = round2(base * (n - 1));
    const amount = isLast ? round2(Math.max(0, totalDue - prevSum)) : base;
    return {
      id: `eq-${idx + 1}`,
      name: `Guest ${idx + 1}`,
      amount: amount.toFixed(2),
    };
  });
}

function makeInitialSeatGroups(order) {
  const rows = buildSeatSplitRows(order);
  const unsettled = rows.filter(
    (r) => !isSeatSettled(order?.paymentSplits, r.seatNumber, order),
  );
  const source = unsettled.length > 0 ? unsettled : rows;
  return source.map((r, idx) => {
    const seat = normalizeSeatNumber(r.seatNumber);
    return {
      id: `seat-${seat == null ? "table" : seat}-${idx}`,
      seatNumbers: [seat],
      name: formatSeatLabel(seat),
      amount: round2(r.amount),
      isMerged: false,
    };
  });
}

function getDefaultSeatCount(order) {
  if (!order) return 2;
  const itemSeatNumbers = (order.items || [])
    .map((it) => normalizeSeatNumber(it?.seatNumber ?? it?.seat))
    .filter((n) => n != null && n >= 1);
  const maxItemSeat = itemSeatNumbers.length ? Math.max(...itemSeatNumbers) : 0;
  const guestCountNum = Number(order.guestCount) || 0;
  return Math.max(2, Math.min(12, Math.max(guestCountNum, maxItemSeat)));
}

function makeInitialItemGroups(count = 2) {
  const n = Math.max(2, Math.min(12, Math.floor(Number(count) || 2)));
  return Array.from({ length: n }, (_, i) => ({
    id: `item-bill-${i + 1}`,
    name: `Seat ${i + 1}`,
    itemRefs: [],
  }));
}

export default function SplitPrintBillModal({
  isOpen,
  onClose,
  order,
  onConfirmSlips,
}) {
  const [mode, setMode] = useState("full"); // full | by_seat | by_items | equal
  const [seatGroups, setSeatGroups] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [splitCount, setSplitCount] = useState(2);
  const [equalRows, setEqualRows] = useState([]);
  const [itemGroups, setItemGroups] = useState(() =>
    makeInitialItemGroups(getDefaultSeatCount(order)),
  );
  const [lastOpenKey, setLastOpenKey] = useState(null);

  const orderTotal = useMemo(() => {
    if (!order) return 0;
    return round2(Number(order.totalAmount) || 0);
  }, [order]);

  const remainingDue = useMemo(() => {
    if (!order) return 0;
    const seatRows = buildSeatSplitRows(order);
    const unsettled = seatRows.filter(
      (r) => !isSeatSettled(order?.paymentSplits, r.seatNumber, order),
    );
    if (unsettled.length > 0 && unsettled.length < seatRows.length) {
      return round2(
        unsettled.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
      );
    }
    return orderTotal;
  }, [order, orderTotal]);

  const hasMultipleSeats = useMemo(() => {
    if (!order) return false;
    return makeInitialSeatGroups(order).length > 1;
  }, [order]);

  const orderDraftKey = order
    ? `${order._id || order.id || "order"}-${remainingDue}-${order.items?.length || 0}`
    : null;
  if (orderDraftKey && orderDraftKey !== lastOpenKey) {
    const initialSeats = makeInitialSeatGroups(order);
    const defaultCount = getDefaultSeatCount(order);
    setLastOpenKey(orderDraftKey);
    setSeatGroups(initialSeats);
    setSelectedIds([]);
    setMode(initialSeats.length > 1 ? "by_seat" : "full");
    setSplitCount(defaultCount);
    setEqualRows(makeEqualRows(remainingDue, defaultCount));
    setItemGroups(makeInitialItemGroups(defaultCount));
  }

  if (!isOpen || !order) return null;

  const toggleSelectSeat = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleGroupSelected = () => {
    if (selectedIds.length < 2) {
      toast.error("Select at least 2 seats to group together.");
      return;
    }
    const pickedSet = new Set(selectedIds);
    const picked = seatGroups.filter((g) => pickedSet.has(g.id));
    const remaining = seatGroups.filter((g) => !pickedSet.has(g.id));
    const mergedSeats = [];
    const seen = new Set();
    for (const g of picked) {
      for (const s of g.seatNumbers) {
        const key = s == null ? "table" : String(s);
        if (seen.has(key)) continue;
        seen.add(key);
        mergedSeats.push(s);
      }
    }
    const mergedAmount = round2(
      picked.reduce((sum, g) => sum + (Number(g.amount) || 0), 0),
    );
    const mergedName = formatMergedSeatLabel(mergedSeats);
    setSeatGroups([
      ...remaining,
      {
        id: `merged-${Date.now()}`,
        seatNumbers: mergedSeats,
        name: mergedName,
        amount: mergedAmount,
        isMerged: mergedSeats.length > 1,
      },
    ]);
    setSelectedIds([]);
  };

  const handleResetSeats = () => {
    setSeatGroups(makeInitialSeatGroups(order));
    setSelectedIds([]);
  };

  const applySplitCount = (nextCount) => {
    const n = Math.max(2, Math.min(12, Math.floor(Number(nextCount) || 2)));
    setSplitCount(n);
    setEqualRows(makeEqualRows(remainingDue, n));
  };

  const equalAllocated = round2(
    equalRows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
  );
  const equalDiff = round2(remainingDue - equalAllocated);

  const handlePrintConfirm = () => {
    if (mode === "full") {
      onConfirmSlips(null);
      return;
    }

    if (mode === "by_seat") {
      if (seatGroups.length === 0) {
        toast.error("No seat items found to print.");
        return;
      }
      const slips = seatGroups.map((g, idx) => ({
        id: g.id || `seat-slip-${idx}`,
        label: `${g.name} ($${round2(g.amount).toFixed(2)})`,
        order,
        jobMetadata: {
          isPrePaymentBill: true,
          hidePaymentSection: true,
          isSplitReceipt: true,
          filterReceiptBySeat: true,
          splitSeatNumber: g.seatNumbers.length === 1 ? g.seatNumbers[0] : null,
          splitSeatNumbers: g.seatNumbers,
          splitName: g.name,
          splitAmount: round2(g.amount),
          partyName: g.name,
        },
      }));
      onConfirmSlips(slips);
      return;
    }

    if (mode === "by_items") {
      const unassigned = getUnassignedItemUnitsCount(
        order.items || [],
        itemGroups,
      );
      if (unassigned > 0) {
        toast.error(
          `Assign all remaining items (${unassigned}) to a bill before printing.`,
        );
        return;
      }
      const nonEmptyGroups = itemGroups.filter(
        (g) => Array.isArray(g.itemRefs) && g.itemRefs.length > 0,
      );
      if (nonEmptyGroups.length === 0) {
        toast.error("Assign items to at least one bill.");
        return;
      }
      const groupTotals = computeItemSplitGroupTotals(
        order,
        nonEmptyGroups,
        remainingDue,
      );
      const slips = nonEmptyGroups.map((g, idx) => {
        const gt = groupTotals[idx] || {};
        const labelName =
          String(g.name || `Seat ${idx + 1}`).trim() || `Seat ${idx + 1}`;
        const amt = round2(gt.totalAmount || 0);
        return {
          id: g.id || `item-slip-${idx}`,
          label: `${labelName} ($${amt.toFixed(2)})`,
          order,
          jobMetadata: {
            isPrePaymentBill: true,
            hidePaymentSection: true,
            isSplitReceipt: true,
            filterReceiptByItems: true,
            splitItemRefs: g.itemRefs,
            splitName: labelName,
            splitAmount: amt,
            partyName: labelName,
          },
        };
      });
      onConfirmSlips(slips);
      return;
    }

    if (equalRows.length < 2) {
      toast.error("Add at least 2 split bills.");
      return;
    }
    if (Math.abs(equalDiff) > 0.02) {
      toast.error(
        `Split amounts must equal $${remainingDue.toFixed(2)} (remaining $${equalDiff.toFixed(2)}).`,
      );
      return;
    }
    const slips = equalRows.map((row, idx) => {
      const label = String(row.name || `Guest ${idx + 1}`).trim() || `Guest ${idx + 1}`;
      const amt = round2(Number(row.amount) || 0);
      return {
        id: row.id || `equal-slip-${idx}`,
        label: `${label} ($${amt.toFixed(2)})`,
        order,
        jobMetadata: {
          isPrePaymentBill: true,
          hidePaymentSection: true,
          isSplitReceipt: true,
          splitName: label,
          splitAmount: amt,
          partyName: label,
        },
      };
    });
    onConfirmSlips(slips);
  };

  return (
    <div
      className="fixed inset-0 z-75 flex items-center justify-center p-4 bg-zinc-900/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Print Bill Options"
    >
      <div className="bg-surface rounded-2xl w-full max-w-2xl max-h-[95vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-extrabold text-foreground">
              Print Bill {order.orderNumber ? `#${order.orderNumber}` : ""}
            </h2>
            <p className="text-xs font-medium text-muted-foreground mt-0.5">
              Choose full bill or split bills (pre-payment, no payment recorded)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-600 hover:bg-surface-muted"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-zinc-100 p-1">
            <button
              type="button"
              onClick={() => setMode("full")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 px-2.5 text-xs sm:text-sm font-bold transition-colors ${
                mode === "full"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              Full Bill
            </button>
            <button
              type="button"
              onClick={() => setMode("by_seat")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 px-2.5 text-xs sm:text-sm font-bold transition-colors ${
                mode === "by_seat"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              By Seat
            </button>
            <button
              type="button"
              onClick={() => setMode("by_items")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 px-2.5 text-xs sm:text-sm font-bold transition-colors ${
                mode === "by_items"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              By Items
            </button>
            <button
              type="button"
              onClick={() => setMode("equal")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 px-2.5 text-xs sm:text-sm font-bold transition-colors ${
                mode === "equal"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <Divide className="w-3.5 h-3.5" />
              Equal / Custom
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {mode === "full" && (
            <div className="rounded-xl border border-border bg-surface-muted p-4 space-y-2">
              <div className="flex items-center justify-between text-sm font-bold text-zinc-700">
                <span>Order Total (All Items)</span>
                <span className="text-xl font-black text-foreground">
                  ${orderTotal.toFixed(2)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Prints a single combined bill for the entire table/order with no payment section.
              </p>
            </div>
          )}

          {mode === "by_seat" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-muted-foreground">
                  {hasMultipleSeats
                    ? "Select 2+ seats to combine them into one bill, or print each separately."
                    : "Single seat/table bill."}
                </p>
                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedIds.length >= 2 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleGroupSelected}
                      className="h-7 px-2.5 text-xs font-bold border-primary/35 bg-primary-soft text-primary hover:bg-primary-soft"
                    >
                      <Layers className="w-3 h-3 mr-1" />
                      Group ({selectedIds.length})
                    </Button>
                  )}
                  {seatGroups.some((g) => g.isMerged) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleResetSeats}
                      className="h-7 px-2.5 text-xs font-bold"
                    >
                      <RotateCcw className="w-3 h-3 mr-1" />
                      Reset
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                {seatGroups.map((group) => {
                  const checked = selectedIds.includes(group.id);
                  return (
                    <label
                      key={group.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                        checked
                          ? "border-primary bg-orange-50/40"
                          : "border-border bg-surface hover:border-zinc-300"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {seatGroups.length > 1 && (
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectSeat(group.id)}
                            className="w-4 h-4 accent-orange-500 rounded shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-foreground truncate">
                            {group.name}
                          </div>
                          {group.isMerged && (
                            <div className="text-[11px] font-semibold text-primary">
                              Combined bill
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="text-sm font-black text-foreground tabular-nums shrink-0">
                        ${round2(group.amount).toFixed(2)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {mode === "by_items" && (
            <ItemSplitPicker
              order={order}
              groups={itemGroups}
              onChangeGroups={setItemGroups}
              totalDue={remainingDue}
              addLabel="Add Bill"
            />
          )}

          {mode === "equal" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {[2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => applySplitCount(n)}
                      className={`h-8 w-8 rounded-lg text-xs font-bold border transition-colors ${
                        splitCount === n
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface text-zinc-700 hover:bg-surface-muted"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applySplitCount(splitCount - 1)}
                    className="h-8 w-8 rounded-lg border border-border flex items-center justify-center text-zinc-700 hover:bg-surface-muted"
                    aria-label="Decrease split count"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center text-sm font-bold text-foreground">
                    {splitCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => applySplitCount(splitCount + 1)}
                    className="h-8 w-8 rounded-lg border border-border flex items-center justify-center text-zinc-700 hover:bg-surface-muted"
                    aria-label="Increase split count"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {equalRows.map((row, idx) => (
                  <div
                    key={row.id}
                    className="flex items-center gap-2 rounded-xl border border-border bg-zinc-50/50 p-2"
                  >
                    <Input
                      type="text"
                      value={row.name}
                      onChange={(e) => {
                        const next = [...equalRows];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setEqualRows(next);
                      }}
                      placeholder={`Guest ${idx + 1}`}
                      className="h-9 text-sm bg-surface flex-1 min-w-0"
                    />
                    <div className="relative w-28 shrink-0">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400">
                        $
                      </span>
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.amount}
                        onChange={(e) => {
                          const next = [...equalRows];
                          next[idx] = { ...next[idx], amount: e.target.value };
                          setEqualRows(next);
                        }}
                        className="h-9 pl-6 text-sm font-bold bg-surface tabular-nums"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-xs font-bold px-1">
                <span className="text-muted-foreground">
                  Target: ${remainingDue.toFixed(2)}
                </span>
                <span
                  className={
                    Math.abs(equalDiff) <= 0.02
                      ? "text-emerald-600"
                      : "text-destructive"
                  }
                >
                  {Math.abs(equalDiff) <= 0.02
                    ? "Balanced"
                    : `Remaining: $${equalDiff.toFixed(2)}`}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-zinc-100 bg-zinc-50/60 flex gap-2.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="flex-1 h-11 font-bold"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handlePrintConfirm}
            className="flex-1 h-11 bg-primary hover:bg-primary-hover text-white font-bold gap-2"
          >
            <Printer className="w-4 h-4" />
            {mode === "full"
              ? "Preview & Print Bill"
              : mode === "by_seat"
                ? `Preview & Print (${seatGroups.length})`
                : mode === "by_items"
                  ? `Preview & Print (${
                      itemGroups.filter(
                        (g) => Array.isArray(g.itemRefs) && g.itemRefs.length > 0,
                      ).length
                    })`
                  : `Preview & Print (${equalRows.length})`}
          </Button>
        </div>
      </div>
    </div>
  );
}
