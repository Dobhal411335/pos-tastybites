"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  CreditCard,
  DoorOpen,
  Loader2,
  Plus,
  Printer,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import PrintPreviewModal from "@/components/receipts/PrintPreviewModal";
import {
  filterItemsBySplitRefs,
  formatMergedSeatLabel,
  formatSeatLabel,
  normalizeSeatNumber,
} from "@/lib/orders/seatHelpers";
import {
  getOrderLocationLabel,
  getOrderPartyLabel,
  shouldShowTable,
} from "@/utils/orderDisplay";
import {
  buildPaymentSplitReceiptSlips,
  seatsFromSplit,
  splitDisplayName,
} from "@/utils/receiptSlips";
import {
  getItemLineTotal,
  getReceiptModifierLines,
  formatReceiptModifierPriceSuffix,
  groupOrderItemsForDisplay,
} from "@/utils/productChoices";
import { getOfferDetailLines, isOfferItem } from "@/utils/offerDetails";

function money(n) {
  return `$${Number(n || 0).toFixed(2)}`;
}

export default function SalesPaymentThankYouPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = params?.orderId;
  const sessionIdParam = searchParams?.get("sessionId") || null;
  const returnTo = searchParams?.get("returnTo") || null;
  const tabParam = searchParams?.get("tab") || null;
  const seatsParam = searchParams?.get("seats") || "";
  const seatParam = searchParams?.get("seat");
  const seatMode =
    seatParam === null || seatParam === undefined || seatParam === ""
      ? seatsParam
        ? seatsParam.split(",")[0]
        : null
      : seatParam === "table"
        ? "table"
        : seatParam;

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [isSeatReleaseOpen, setIsSeatReleaseOpen] = useState(false);
  const [isNewOrderReleaseOpen, setIsNewOrderReleaseOpen] = useState(false);
  const [isReleasing, setIsReleasing] = useState(false);
  const [tableReleased, setTableReleased] = useState(false);
  const [seatReleased, setSeatReleased] = useState(false);

  const resolvedSessionId = useMemo(() => {
    if (sessionIdParam) return sessionIdParam;
    const raw = order?.tableSession;
    if (!raw) return null;
    if (typeof raw === "object") return raw._id || raw.id || null;
    return raw;
  }, [sessionIdParam, order?.tableSession]);

  const paymentSplits = useMemo(
    () => (Array.isArray(order?.paymentSplits) ? order.paymentSplits : []),
    [order?.paymentSplits],
  );

  const seatPayNumber =
    seatMode === "table" || seatMode === "TABLE"
      ? null
      : seatMode != null
        ? normalizeSeatNumber(seatMode)
        : null;

  const seatPayNumbers = useMemo(() => {
    // 1. Explicit merged seats from query param (?seats=3,4)
    if (seatsParam) {
      const parsed = [
        ...new Set(
          seatsParam
            .split(",")
            .map((s) => normalizeSeatNumber(s))
            .filter((n) => n != null && n >= 1),
        ),
      ].sort((a, b) => a - b);
      if (parsed.length > 0) return parsed;
    }
    // 2. Fallback: if a single seat was passed, check if it was paid inside a merged split
    if (seatPayNumber != null && paymentSplits.length > 0) {
      for (let i = paymentSplits.length - 1; i >= 0; i -= 1) {
        const splitSeats = seatsFromSplit(paymentSplits[i]);
        if (splitSeats.length > 1 && splitSeats.includes(seatPayNumber)) {
          return [...new Set(splitSeats)].sort((a, b) => a - b);
        }
      }
      return [seatPayNumber];
    }
    return seatPayNumber != null ? [seatPayNumber] : [];
  }, [seatsParam, seatPayNumber, paymentSplits]);

  const seatPayLabel =
    seatMode != null
      ? seatPayNumbers.length > 1
        ? formatMergedSeatLabel(seatPayNumbers)
        : formatSeatLabel(seatPayNumber)
      : null;

  const isPartial =
    String(order?.paymentStatus || "").toUpperCase() === "PARTIAL";

  const seatRows = useMemo(() => {
    if (!paymentSplits.length) return [];
    const allItems = Array.isArray(order?.items) ? order.items : [];
    return paymentSplits.map((split, index) => {
      const seats = seatsFromSplit(split);
      const itemRefs =
        Array.isArray(split?.itemRefs) && split.itemRefs.length > 0
          ? split.itemRefs
          : null;
      const assignedItems = itemRefs
        ? filterItemsBySplitRefs(allItems, itemRefs)
        : [];
      const tip = Number(split.tipAmount) || 0;
      const cash = Number(split.cashAmount) || 0;
      const card = Number(split.cardAmount) || 0;
      const gift =
        Number(split.giftAmount) ||
        Number(split.giftcardUsedAmount) ||
        Number(split.giftUseAmount) ||
        0;
      const amount = Number(split.amount) || cash + card + gift || 0;
      return {
        id: split._id || split.id || `split-${index}`,
        name: splitDisplayName(split, index),
        seatsLabel:
          !itemRefs && seats.length > 1
            ? formatMergedSeatLabel(seats)
            : !itemRefs && seats.length === 1
              ? formatSeatLabel(seats[0])
              : null,
        assignedItems,
        method: String(split.method || split.paymentMethod || "").trim() || "—",
        amount,
        tip,
        cash,
        card,
        gift,
        cardBreakdown: Array.isArray(split.cardBreakdown)
          ? split.cardBreakdown.filter((c) => Number(c?.amount) > 0)
          : [],
      };
    });
  }, [paymentSplits, order?.items]);

  const grandTotal = useMemo(() => {
    const base = Number(order?.totalAmount) || 0;
    const tip = Number(order?.tipAmount) || 0;
    if (paymentSplits.length) {
      const fromSplits = paymentSplits.reduce((sum, s) => {
        return (
          sum +
          (Number(s.amount) || 0) +
          (Number(s.tipAmount) || 0)
        );
      }, 0);
      if (fromSplits > 0.009) return fromSplits;
    }
    return base + tip;
  }, [order, paymentSplits]);

  const isTableSession = Boolean(resolvedSessionId);

  const printSlips = useMemo(
    () => buildPaymentSplitReceiptSlips(order),
    [order],
  );

  const goBack = useCallback(
    (extraQuery) => {
      if (returnTo) {
        let url = returnTo;
        if (extraQuery) {
          const sep = returnTo.includes("?") ? "&" : "?";
          url = `${returnTo}${sep}${extraQuery}`;
        }
        router.push(url);
        return;
      }
      if (resolvedSessionId) {
        router.push(
          `/sales/orders/${resolvedSessionId}${
            extraQuery ? `?${extraQuery}` : ""
          }`,
        );
        return;
      }
      if (order?.source === "STAFF") {
        router.push("/sales/staff");
        return;
      }
      if (order?.source === "TAKEAWAY" || order?.source === "WALK_IN") {
        router.push("/sales/take-away");
        return;
      }
      router.push("/sales/today");
    },
    [returnTo, resolvedSessionId, order?.source, router],
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!orderId) return;
      setLoading(true);
      setError("");
      try {
        if (typeof window !== "undefined") {
          const cached = sessionStorage.getItem(`payment-thankyou-${orderId}`);
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (parsed && parsed._id) setOrder(parsed);
            } catch {
              /* ignore bad cache */
            }
          }
        }
        const res = await fetch(`/api/orders/${orderId}`);
        const json = await res.json();
        if (cancelled) return;
        if (!json.success || !json.data) {
          setError(json.message || "Order not found");
          return;
        }
        setOrder(json.data);
        try {
          sessionStorage.removeItem(`payment-thankyou-${orderId}`);
        } catch {
          /* ignore */
        }
      } catch {
        if (!cancelled) setError("Failed to load order");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  const releaseSession = async (sid) => {
    if (!sid) return false;
    try {
      const res = await fetch("/api/sales/sessions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sid, action: "RELEASE" }),
      });
      const json = await res.json();
      return Boolean(json.success);
    } catch {
      return false;
    }
  };

  const releaseSeat = async ({ sid, oid, seat, seats }) => {
    if (!sid || !oid) return false;
    try {
      const body =
        Array.isArray(seats) && seats.length > 1
          ? {
              sessionId: sid,
              action: "RELEASE_SEAT",
              orderId: oid,
              seatNumbers: seats,
            }
          : {
              sessionId: sid,
              action: "RELEASE_SEAT",
              orderId: oid,
              seatNumber: seat == null ? "table" : seat,
            };
      const res = await fetch("/api/sales/sessions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.message || "Could not release seat");
        return false;
      }
      return true;
    } catch {
      toast.error("Could not release seat");
      return false;
    }
  };

  const goToNewOrderOnTable = useCallback(() => {
    if (resolvedSessionId) {
      router.push(`/sales/orders/${resolvedSessionId}?fresh=1`);
      return;
    }
    if (order?.source === "STAFF") {
      router.push("/sales/staff");
      return;
    }
    if (order?.source === "TAKEAWAY" || order?.source === "WALK_IN") {
      router.push("/sales/take-away");
      return;
    }
    router.push("/sales/today");
  }, [resolvedSessionId, order?.source, router]);

  const handleReleaseTable = async ({ thenGoFloor = true } = {}) => {
    if (!resolvedSessionId) return false;
    setIsReleasing(true);
    const ok = await releaseSession(resolvedSessionId);
    setIsReleasing(false);
    if (ok) {
      setTableReleased(true);
      toast.success("Table released");
      if (thenGoFloor) router.push("/floor");
      return true;
    }
    toast.error("Could not release table");
    return false;
  };

  const handleReleaseCurrentSeat = async () => {
    if (!resolvedSessionId || !(order?._id || orderId)) return false;
    setIsReleasing(true);
    const ok = await releaseSeat({
      sid: resolvedSessionId,
      oid: order?._id || orderId,
      seat: seatPayNumber,
      seats: seatPayNumbers,
    });
    setIsReleasing(false);
    if (ok) {
      setSeatReleased(true);
      toast.success(`${seatPayLabel || "Seat"} released`);
      return true;
    }
    return false;
  };

  const goToPaymentPage = useCallback(() => {
    const id = order?._id || orderId;
    if (!id) return;
    const q = new URLSearchParams();
    if (resolvedSessionId) q.set("sessionId", String(resolvedSessionId));
    if (returnTo) q.set("returnTo", returnTo);
    q.set("tab", tabParam || "by_seat");
    router.push(`/sales/payment/${id}?${q.toString()}`);
  }, [order?._id, orderId, resolvedSessionId, returnTo, tabParam, router]);

  const handleDone = () => {
    // Seat-only pays offer seat release on the button itself; avoid double prompt if already released.
    if (seatMode != null && resolvedSessionId && !tableReleased && !seatReleased) {
      setIsSeatReleaseOpen(true);
      return;
    }
    goBack(isPartial || seatMode != null ? "refreshPay=1" : undefined);
  };

  const handleNewOrder = () => {
    if (isTableSession && !tableReleased) {
      setIsNewOrderReleaseOpen(true);
      return;
    }
    if (tableReleased) {
      router.push("/floor");
      return;
    }
    goToNewOrderOnTable();
  };

  if (loading && !order) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center bg-surface-muted">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm font-semibold">Loading receipt…</p>
        </div>
      </div>
    );
  }

  if (error && !order) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center gap-4 bg-surface-muted px-4">
        <p className="text-sm font-bold text-foreground">{error}</p>
        <Button
          type="button"
          onClick={() => goBack()}
          className="rounded-xl border border-secondary-border bg-secondary px-4 font-bold text-secondary-foreground hover:bg-secondary-hover"
        >
          Go back
        </Button>
      </div>
    );
  }

  const party = getOrderPartyLabel(order) || order?.partyName || order?.guestName;
  const location = getOrderLocationLabel(order);
  const orderNumber = order?.orderNumber || "—";

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-surface-muted">
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% -10%, var(--primary-soft), transparent 55%), radial-gradient(ellipse 60% 40% at 80% 100%, var(--success-soft), transparent 50%)",
        }}
      />

      {/* Full-width scroll so the orange scrollbar sits on the page edge */}
      <div className="relative z-10 min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
        <div className="flex flex-col items-center text-center">
          <motion.div
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 18 }}
            className="relative flex h-24 w-24 items-center justify-center"
          >
            <motion.span
              className="absolute inset-0 rounded-full bg-emerald-400/25"
              initial={{ scale: 0.8, opacity: 0.9 }}
              animate={{ scale: 1.45, opacity: 0 }}
              transition={{
                duration: 1.2,
                repeat: Infinity,
                ease: "easeOut",
              }}
            />
            <motion.span
              className="absolute inset-2 rounded-full bg-emerald-500/20"
              initial={{ scale: 0.9, opacity: 0.8 }}
              animate={{ scale: 1.25, opacity: 0 }}
              transition={{
                duration: 1.2,
                repeat: Infinity,
                ease: "easeOut",
                delay: 0.2,
              }}
            />
            <div className="bw-invert-surface relative flex h-20 w-20 items-center justify-center rounded-full bg-success text-success-foreground border-2 border-success-border shadow-sm">
              <motion.div
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.15 }}
              >
                <Check
                  className="h-10 w-10"
                  strokeWidth={3}
                  aria-hidden
                />
              </motion.div>
            </div>
          </motion.div>

          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.35 }}
            className="mt-5 space-y-1"
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-foreground">
              {isPartial ? "Payment recorded" : "Order completed"}
            </p>
            <h1 className="text-3xl font-black tracking-tight text-foreground sm:text-4xl">
              Thank you
            </h1>
            <p className="text-sm font-semibold text-muted-foreground">
              {isPartial
                ? "Receipt slip is on the way to the printer."
                : "Payment collected · receipt is printing."}
            </p>
          </motion.div>
        </div>

        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.32, duration: 0.4 }}
          className="mt-4 space-y-4"
        >
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
                  Order
                </p>
                <p className="mt-0.5 text-2xl font-black tabular-nums text-foreground">
                  #{orderNumber}
                </p>
                {party ? (
                  <p className="mt-1 text-sm font-bold text-muted-foreground">
                    Party · {party}
                  </p>
                ) : null}
                {shouldShowTable(order) && location ? (
                  <p className="text-sm font-semibold text-muted-foreground">
                    {location}
                  </p>
                ) : null}
                {seatPayLabel ? (
                  <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-primary">
                    Paid · {seatPayLabel}
                  </p>
                ) : null}
              </div>
              <div className="text-right">
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
                  Collected
                </p>
                <p className="mt-0.5 text-2xl font-black tabular-nums text-foreground">
                  {money(grandTotal)}
                </p>
                <p className="mt-1 text-xs font-bold text-muted-foreground">
                  {String(order?.paymentMethod || "").trim() ||
                    (isPartial ? "Partial" : "Paid")}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm font-semibold text-muted-foreground sm:grid-cols-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Subtotal
                </p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {money(order?.subTotal)}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Tax
                </p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {money(order?.taxTotal)}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Tip
                </p>
                <p className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                  {money(order?.tipAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Server
                </p>
                <p className="mt-0.5 truncate text-base font-bold text-foreground">
                  {order?.processedByName || "—"}
                </p>
              </div>
            </div>
          </div>

          {seatRows.length > 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-500" />
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-indigo-600">
                  {seatRows.some((r) => r.assignedItems?.length > 0)
                    ? "Guests & items"
                    : seatRows.length > 1
                      ? "Seats & splits"
                      : "Payment group"}
                </p>
              </div>
              <ul className="space-y-2">
                {seatRows.map((row) => (
                  <li
                    key={row.id}
                    className="rounded-xl border border-border bg-surface-muted px-3.5 py-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-foreground">
                          {row.name}
                        </p>
                        {row.seatsLabel ? (
                          <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">
                            {row.seatsLabel}
                          </p>
                        ) : null}
                        {row.cardBreakdown?.length >= 2 ||
                        (row.cash > 0 && row.card > 0) ||
                        row.gift > 0 ? null : (
                          <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">
                            {row.method}
                            {row.cash > 0 ? ` · Cash ${money(row.cash)}` : ""}
                            {row.card > 0 ? ` · Card ${money(row.card)}` : ""}
                            {row.tip > 0 ? ` · Tip ${money(row.tip)}` : ""}
                          </p>
                        )}
                      </div>
                      <p className="shrink-0 text-sm font-black tabular-nums text-foreground">
                        {money(row.amount + row.tip)}
                      </p>
                    </div>
                    {row.cardBreakdown?.length >= 2 ||
                    (row.cash > 0 && row.card > 0) ||
                    row.gift > 0 ? (
                      <div className="border-t border-border pt-2 space-y-1">
                        {row.gift > 0 ? (
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
                            <span>Gift Card</span>
                            <span className="tabular-nums text-foreground">
                              {money(row.gift)}
                            </span>
                          </div>
                        ) : null}
                        {row.cash > 0 ? (
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
                            <span>Cash</span>
                            <span className="tabular-nums text-foreground">
                              {money(row.cash)}
                            </span>
                          </div>
                        ) : null}
                        {row.cardBreakdown?.length >= 2 ? (
                          row.cardBreakdown.map((c, cIdx) => (
                            <div
                              key={`${row.id}-card-${cIdx}-${c.cardType}`}
                              className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground"
                            >
                              <span>Card ({c.cardType || "Card"})</span>
                              <span className="tabular-nums text-foreground">
                                {money(c.amount)}
                              </span>
                            </div>
                          ))
                        ) : row.card > 0 ? (
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted-foreground">
                            <span>Card</span>
                            <span className="tabular-nums text-foreground">
                              {money(row.card)}
                            </span>
                          </div>
                        ) : null}
                        {row.tip > 0 ? (
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-primary">
                            <span>Tip</span>
                            <span className="tabular-nums">
                              {money(row.tip)}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    {row.assignedItems?.length > 0 ? (
                      <ul className="border-t border-border pt-2 space-y-1">
                        {row.assignedItems.map((it, itIdx) => {
                          const qty = Math.max(1, Number(it?.qty ?? it?.quantity) || 1);
                          const lineTotal = getItemLineTotal(it);
                          return (
                            <li
                              key={`${row.id}-item-${itIdx}`}
                              className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground"
                            >
                              <span className="truncate">
                                {qty}× {it.name || "Item"}
                              </span>
                              <span className="shrink-0 tabular-nums text-foreground">
                                {money(lineTotal)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {Array.isArray(order?.items) && order.items.length > 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="mb-3 text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
                Order items
              </p>
              {order.offerFulfillmentDate ? (
                <p className="mb-3 rounded-lg border border-violet-100 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-800">
                  Offer date · {order.offerFulfillmentDate}
                </p>
              ) : null}
              <ul className="space-y-2.5">
                {groupOrderItemsForDisplay(order.items).map((entry, entryIdx) => {
                  if (entry.type === "group") {
                    const groupTotal = [...entry.mainItems, ...entry.extraItems].reduce(
                      (sum, it) => sum + getItemLineTotal(it),
                      0,
                    );
                    const mainSectionIds = new Set(
                      entry.mainItems.map((m) => m.groupSectionId).filter(Boolean),
                    );
                    const extrasBySection = new Map();
                    const unlinkedExtras = [];
                    for (const ex of entry.extraItems) {
                      const secId = ex.groupSectionId;
                      if (secId && mainSectionIds.has(secId)) {
                        if (!extrasBySection.has(secId)) extrasBySection.set(secId, []);
                        extrasBySection.get(secId).push(ex);
                      } else {
                        unlinkedExtras.push(ex);
                      }
                    }

                    return (
                      <li
                        key={entry.key || `grp-${entryIdx}`}
                        className="rounded-xl border border-border bg-surface-muted px-3.5 py-3 text-sm"
                      >
                        <div className="flex justify-between gap-3">
                          <span className="min-w-0 font-bold text-foreground">
                            {entry.displayCode ? `${entry.displayCode} ` : ""}
                            {entry.displayName}
                          </span>
                          <span className="shrink-0 font-black tabular-nums text-foreground">
                            {money(groupTotal)}
                          </span>
                        </div>
                        <div className="mt-2 space-y-2.5 border-l-2 border-border pl-3">
                          {entry.mainItems.map((it, mIdx) => {
                            const modifierLines = getReceiptModifierLines(it, {
                              includeSubOptions: true,
                              includeDressingOptions: true,
                            });
                            const linkedExtras = it.groupSectionId
                              ? extrasBySection.get(it.groupSectionId) || []
                              : [];
                            const sectionTotal =
                              getItemLineTotal(it) +
                              linkedExtras.reduce(
                                (sum, ex) => sum + getItemLineTotal(ex),
                                0,
                              );
                            return (
                              <div
                                key={it.cartId || `m-${mIdx}`}
                                className={
                                  mIdx > 0
                                    ? "border-t border-dashed border-border pt-2"
                                    : ""
                                }
                              >
                                <div className="flex justify-between gap-2 text-xs font-bold text-foreground">
                                  <span>
                                    {it.qty} ×{" "}
                                    {it.size && it.size !== "Standard"
                                      ? it.size
                                      : it.name || it.productName || "Item"}
                                  </span>
                                  <span className="shrink-0 tabular-nums">
                                    {money(sectionTotal)}
                                  </span>
                                </div>
                                {modifierLines.length > 0 ? (
                                  <ul className="mt-1 space-y-0.5 pl-3 text-xs text-muted-foreground">
                                    {modifierLines.map((line, lineIdx) => {
                                      const priceSuffix =
                                        formatReceiptModifierPriceSuffix(line);
                                      return (
                                        <li key={`${line.kind}-${lineIdx}`}>
                                          {line.text}
                                          {priceSuffix ? (
                                            <span className="font-bold text-foreground">
                                              {priceSuffix}
                                            </span>
                                          ) : null}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                ) : null}
                                {linkedExtras.length > 0 ? (
                                  <div className="mt-1.5 pl-3 space-y-0.5">
                                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                      Addons:
                                    </p>
                                    {linkedExtras.map((ex, exIdx) => (
                                      <div
                                        key={ex.cartId || `lex-${exIdx}`}
                                        className="flex justify-between gap-2 text-xs text-foreground"
                                      >
                                        <span>
                                          + {ex.qty} ×{" "}
                                          {ex.name || ex.productName || "Extra"}
                                        </span>
                                        <span className="shrink-0 font-semibold tabular-nums text-muted-foreground">
                                          +{money(getItemLineTotal(ex))}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : null}
                                {it.notes ? (
                                  <p className="mt-1 pl-3 text-xs font-medium italic text-amber-800">
                                    Remark: {it.notes}
                                  </p>
                                ) : null}
                              </div>
                            );
                          })}
                          {unlinkedExtras.length > 0 ? (
                            <div className="border-t border-dashed border-border pt-2 space-y-1">
                              {unlinkedExtras.map((ex, eIdx) => (
                                <div
                                  key={ex.cartId || `uex-${eIdx}`}
                                  className="flex justify-between gap-2 text-xs text-foreground"
                                >
                                  <span>
                                    + {ex.qty} ×{" "}
                                    {ex.name || ex.productName || "Extra"}
                                  </span>
                                  <span className="shrink-0 font-semibold tabular-nums text-muted-foreground">
                                    +{money(getItemLineTotal(ex))}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </li>
                    );
                  }

                  const item = entry.item;
                  const idx = entry.idx ?? entryIdx;
                  const offer = isOfferItem(item);
                  const offerLines = offer ? getOfferDetailLines(item) : [];
                  const modifierLines = offer
                    ? []
                    : getReceiptModifierLines(item);
                  return (
                    <li
                      key={item.cartId || `${item.name}-${idx}`}
                      className="rounded-xl border border-border bg-surface-muted px-3.5 py-3 text-sm"
                    >
                      <div className="flex justify-between gap-3">
                        <span className="min-w-0">
                          {offer ? (
                            <span className="mb-1 mr-1.5 inline-block rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700">
                              Offer
                            </span>
                          ) : null}
                          <span className="font-extrabold">{item.qty}×</span>{" "}
                          <span className="font-bold text-foreground">
                            {item.name}
                          </span>
                          {!offer && item.size && item.size !== "Standard"
                            ? ` (${item.size})`
                            : ""}
                        </span>
                        <span className="shrink-0 font-black tabular-nums text-foreground">
                          {money(getItemLineTotal(item))}
                        </span>
                      </div>
                      {offerLines.length > 0 ? (
                        <div className="mt-2 space-y-2 border-t border-border pt-2 text-xs text-muted-foreground">
                          {offerLines.map((line) => (
                            <div key={`${idx}-${line.label}`}>
                              <p className="font-bold text-foreground">
                                {line.label}
                              </p>
                              <ul className="mt-0.5 list-disc space-y-0.5 pl-5">
                                {(line.values || [line.value]).map((value) => (
                                  <li key={`${idx}-${line.label}-${value}`}>
                                    {value}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {modifierLines.length > 0 ? (
                        <ul className="mt-1 space-y-0.5 pl-4 text-xs text-muted-foreground">
                          {modifierLines.map((line, lineIdx) => {
                            const priceSuffix =
                              formatReceiptModifierPriceSuffix(line);
                            return (
                              <li key={`${line.kind}-${lineIdx}`}>
                                {line.text}
                                {priceSuffix ? (
                                  <span className="font-bold text-foreground">
                                    {priceSuffix}
                                  </span>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                      {item.notes ? (
                        <p className="mt-1.5 text-xs font-medium italic text-amber-800">
                          Remark: {item.notes}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <div className="space-y-2">
            {isPartial ? (
              <Button
                type="button"
                onClick={goToPaymentPage}
                className="h-14 w-full rounded-xl border border-secondary-border bg-secondary text-base font-bold text-secondary-foreground shadow-none hover:bg-secondary-hover sm:text-lg"
              >
                <CreditCard className="mr-2 h-5 w-5" />
                Return to Payment (Remaining Seats)
              </Button>
            ) : null}
            <Button
              type="button"
              onClick={handleNewOrder}
              className="h-14 w-full rounded-xl border border-primary-border bg-primary text-base font-bold text-primary-foreground shadow-none hover:bg-primary-hover sm:text-lg"
            >
              <Plus className="mr-2 h-5 w-5" />
              New order
            </Button>
            <div
              className={`grid gap-2 ${
                isTableSession && !tableReleased
                  ? "grid-cols-3"
                  : "grid-cols-2"
              }`}
            >
              <Button
                type="button"
                onClick={() => setIsPrintOpen(true)}
                className="h-14 rounded-xl border border-outline-border bg-outline px-2 text-sm font-bold text-outline-foreground shadow-none hover:bg-outline-hover sm:text-base"
              >
                <Printer className="mr-1.5 h-5 w-5 shrink-0 sm:mr-2" />
                <span className="truncate">
                  Print bill
                  {printSlips && printSlips.length > 1
                    ? ` (${printSlips.length})`
                    : ""}
                </span>
              </Button>
              {isTableSession && !tableReleased ? (
                isPartial && seatMode != null ? (
                  <Button
                    type="button"
                    onClick={handleReleaseCurrentSeat}
                    disabled={isReleasing || seatReleased}
                    className={`h-14 rounded-xl border px-2 text-sm font-bold shadow-none sm:text-base ${
                      seatReleased
                        ? "border-outline-border bg-surface-muted text-muted-foreground cursor-default"
                        : "border-success-border bg-success text-success-foreground hover:bg-success-hover"
                    }`}
                  >
                    {seatReleased ? (
                      <Check className="mr-1.5 h-5 w-5 shrink-0 sm:mr-2" />
                    ) : (
                      <DoorOpen className="mr-1.5 h-5 w-5 shrink-0 sm:mr-2" />
                    )}
                    <span className="truncate">
                      {isReleasing
                        ? "Releasing..."
                        : seatReleased
                          ? `${seatPayLabel || "Seat"} released`
                          : `Release ${seatPayLabel || "seat"}`}
                    </span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => handleReleaseTable({ thenGoFloor: true })}
                    disabled={isReleasing}
                    className="h-14 rounded-xl bg-emerald-700 px-2 text-sm font-bold text-white shadow-none hover:bg-emerald-800 sm:text-base"
                  >
                    <DoorOpen className="mr-1.5 h-5 w-5 shrink-0 sm:mr-2" />
                    <span className="truncate">
                      {isReleasing ? "Releasing..." : "Release table"}
                    </span>
                  </Button>
                )
              ) : null}
              <Button
                type="button"
                onClick={handleDone}
                className="h-14 rounded-xl bg-primary px-2 text-sm font-bold text-white shadow-none hover:bg-primary-hover sm:text-base"
              >
                <span className="truncate">Done</span>
                <ArrowRight className="ml-1.5 h-5 w-5 shrink-0 sm:ml-2" />
              </Button>
            </div>
          </div>

          {tableReleased ? (
            <p className="text-center text-[11px] font-bold text-emerald-700">
              Table released — start a new sitting from the floor.
            </p>
          ) : seatReleased ? (
            <p className="text-center text-[11px] font-bold text-emerald-700">
              {seatPayLabel || "Seat"} released — return to payment to settle the remaining seats.
            </p>
          ) : (
            <p className="text-center text-[11px] font-medium text-muted-foreground">
              <CreditCard className="mr-1 inline h-3.5 w-3.5" />
              {printSlips && printSlips.length > 1
                ? "Print bill opens each seat/group receipt."
                : "You can reprint the customer receipt anytime from Print bill."}
            </p>
          )}
        </motion.div>
        </div>
      </div>

      <PrintPreviewModal
        isOpen={isPrintOpen}
        onClose={() => setIsPrintOpen(false)}
        printType="customer"
        order={order}
        kotItems={order?.items || []}
        restaurantDetails={{
          name: order?.restaurantName || "TASTY BITES",
        }}
        guestCount={order?.guestCount}
        specialNote={order?.specialNote}
        serverName={order?.processedByName}
        slips={printSlips}
      />

      {isSeatReleaseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-surface shadow-2xl">
            <div className="border-b border-border p-5">
              <h2 className="text-lg font-bold text-foreground">
                Release {seatPayLabel || "seat"}?
              </h2>
              <p className="mt-1 text-sm font-semibold text-muted-foreground">
                Payment for {seatPayLabel || "this seat"} is done. Release only
                this seat so other guests can keep dining? The table will stay
                open.
              </p>
            </div>
            <div className="flex gap-2 p-5">
              <button
                type="button"
                disabled={isReleasing}
                onClick={() => {
                  setIsSeatReleaseOpen(false);
                  goBack("refreshPay=1");
                }}
                className="h-12 flex-1 rounded-xl border border-border text-sm font-bold text-foreground"
              >
                Not now
              </button>
              <button
                type="button"
                disabled={isReleasing}
                onClick={async () => {
                  setIsReleasing(true);
                  const ok = await releaseSeat({
                    sid: resolvedSessionId,
                    oid: order?._id || orderId,
                    seat: seatPayNumber,
                    seats: seatPayNumbers,
                  });
                  setIsReleasing(false);
                  setIsSeatReleaseOpen(false);
                  if (ok) toast.success(`${seatPayLabel || "Seat"} released`);
                  goBack("refreshPay=1");
                }}
                className="h-12 flex-1 rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700"
              >
                {isReleasing ? (
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                ) : (
                  `Yes, release ${seatPayLabel || "seat"}`
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {isNewOrderReleaseOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-surface shadow-2xl">
            <div className="border-b border-border p-5">
              <h2 className="text-lg font-bold text-foreground">
                Release this table?
              </h2>
              <p className="mt-1 text-sm font-semibold text-muted-foreground">
                You chose New order before releasing the table. Release it now
                and pick a table on the floor, or keep this table open and start
                another order here.
              </p>
            </div>
            <div className="flex flex-col gap-2 p-5">
              <button
                type="button"
                disabled={isReleasing}
                onClick={async () => {
                  setIsNewOrderReleaseOpen(false);
                  const ok = await handleReleaseTable({ thenGoFloor: true });
                  if (!ok) return;
                }}
                className="h-12 w-full rounded-xl bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700"
              >
                {isReleasing ? (
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                ) : (
                  "Yes, release table"
                )}
              </button>
              <button
                type="button"
                disabled={isReleasing}
                onClick={() => {
                  setIsNewOrderReleaseOpen(false);
                  goToNewOrderOnTable();
                }}
                className="h-12 w-full rounded-xl bg-primary text-sm font-bold text-white hover:bg-primary-hover"
              >
                No, keep table · new order here
              </button>
              <button
                type="button"
                disabled={isReleasing}
                onClick={() => setIsNewOrderReleaseOpen(false)}
                className="h-11 w-full rounded-xl border border-border text-sm font-bold text-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
