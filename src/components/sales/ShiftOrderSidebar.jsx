"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShoppingCart,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  groupItemsBySeat,
  isSeatReleased,
  isSeatSettled,
  normalizeSeatNumber,
} from "@/lib/orders/seatHelpers";
import { getItemLineTotal } from "@/utils/productChoices";
import { getOrderLocationLabel } from "@/utils/orderDisplay";

const SEAT_ACCORDION_STYLES = [
  {
    header: "bg-[#8d9b5e] text-white",
    badge: "bg-white/25 text-white",
  },
  {
    header: "bg-indigo-600 text-white",
    badge: "bg-white/25 text-white",
  },
  {
    header: "bg-teal-600 text-white",
    badge: "bg-white/25 text-white",
  },
  {
    header: "bg-rose-600 text-white",
    badge: "bg-white/25 text-white",
  },
  {
    header: "bg-amber-600 text-white",
    badge: "bg-white/25 text-white",
  },
];

function getSeatAccordionStyle(seatNumber) {
  const n = normalizeSeatNumber(seatNumber);
  if (n == null) {
    return {
      header: "bg-primary text-white",
      badge: "bg-white/25 text-white",
    };
  }
  return SEAT_ACCORDION_STYLES[(n - 1) % SEAT_ACCORDION_STYLES.length];
}

function formatSeatAccordionLabel(seatNumber) {
  const n = normalizeSeatNumber(seatNumber);
  if (n == null) return "Table";
  return `Seat ${String(n).padStart(2, "0")}`;
}

export default function ShiftOrderSidebar({
  order,
  open,
  onClose,
  onOrderUpdated,
  fetchFn = fetch,
}) {
  const [openSeats, setOpenSeats] = useState({});
  const [floorSnapshot, setFloorSnapshot] = useState({
    tables: [],
    sessions: [],
  });
  const [isLoadingFloor, setIsLoadingFloor] = useState(false);

  // Shift Single Item Modal
  const [shiftTargetItem, setShiftTargetItem] = useState(null);
  const [shiftQty, setShiftQty] = useState(1);
  const [shiftTab, setShiftTab] = useState("SAME_TABLE"); // SAME_TABLE | OTHER_TABLE
  const [shiftTargetSeat, setShiftTargetSeat] = useState(1);
  const [shiftTargetTableId, setShiftTargetTableId] = useState("");
  const [shiftTargetSessionId, setShiftTargetSessionId] = useState("");
  const [shiftLinkOverflow, setShiftLinkOverflow] = useState(false);
  const [isShiftingItem, setIsShiftingItem] = useState(false);

  // Move Whole Order Modal
  const [isMoveOrderOpen, setIsMoveOrderOpen] = useState(false);
  const [moveTargetTableId, setMoveTargetTableId] = useState("");
  const [moveTargetSessionId, setMoveTargetSessionId] = useState("");
  const [moveTargetSeat, setMoveTargetSeat] = useState(1);
  const [isMovingOrder, setIsMovingOrder] = useState(false);

  const sessionId = useMemo(() => {
    const raw = order?.tableSession;
    if (!raw) return "";
    return typeof raw === "object"
      ? String(raw._id || raw.id || "")
      : String(raw);
  }, [order?.tableSession]);

  const floorId = useMemo(() => {
    const raw = order?.floor;
    if (!raw) return "";
    return typeof raw === "object"
      ? String(raw._id || raw.id || "")
      : String(raw);
  }, [order?.floor]);

  const loadFloorSnapshot = useCallback(async () => {
    setIsLoadingFloor(true);
    try {
      const res = await fetchFn(
        `/api/sales/floor${floorId ? `?floorId=${encodeURIComponent(floorId)}` : ""}`,
      );
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setFloorSnapshot({
          tables: json.data.tables || [],
          sessions: json.data.sessions || [],
        });
      }
    } catch {
      toast.error("Failed to load floor tables");
    } finally {
      setIsLoadingFloor(false);
    }
  }, [fetchFn, floorId]);

  const items = Array.isArray(order?.items) ? order.items : [];
  const totalQty = items.reduce(
    (s, it) => s + Math.max(1, Number(it?.qty) || 1),
    0,
  );

  const seatGroups = useMemo(() => groupItemsBySeat(items), [items]);

  const sessionSeatNumbers = useMemo(() => {
    const maxFromItems = items.reduce((max, it) => {
      const n = normalizeSeatNumber(it?.seatNumber ?? it?.seat);
      return n != null && n > max ? n : max;
    }, 0);
    const guestCount = Number(order?.guestCount || 0);
    const total = Math.max(maxFromItems, guestCount, 1);
    return Array.from({ length: total }, (_, i) => i + 1);
  }, [items, order?.guestCount]);

  useEffect(() => {
    if (!open || !order?._id) return;
    const nextOpen = {};
    for (const g of seatGroups) {
      nextOpen[g.seatNumber == null ? "table" : String(g.seatNumber)] = true;
    }
    setOpenSeats(nextOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order?._id]);

  const toggleSeatSection = (seatNumber) => {
    const key = seatNumber == null ? "table" : String(seatNumber);
    setOpenSeats((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const getTableId = (t) => String(t?.id || t?._id || "");
  const getSessionId = (s) => String(s?.id || s?._id || "");
  const getSessionsForTable = (tblId, { excludeCurrent = false } = {}) => {
    if (!tblId) return [];
    const target = String(tblId);
    return (floorSnapshot.sessions || []).filter((s) => {
      if (s?.status === "RELEASED") return false;
      if (excludeCurrent && sessionId && getSessionId(s) === String(sessionId)) {
        return false;
      }
      const primary = String(
        s?.tableId || s?.primaryTable?._id || s?.primaryTable || "",
      );
      const linked = Array.isArray(s?.linkedTableIds)
        ? s.linkedTableIds.map(String)
        : Array.isArray(s?.linkedTables)
          ? s.linkedTables.map((t) => String(t?._id || t || ""))
          : [];
      return primary === target || linked.includes(target);
    });
  };

  const openShiftItemModal = async (item) => {
    if (!item) return;
    const currentSeat = normalizeSeatNumber(item.seatNumber ?? item.seat);
    setShiftTargetItem(item);
    setShiftQty(1);
    setShiftTab("SAME_TABLE");
    setShiftLinkOverflow(false);
    setShiftTargetSeat(currentSeat === 1 ? 2 : 1);
    setShiftTargetTableId("");
    setShiftTargetSessionId("");
    await loadFloorSnapshot();
  };

  const openMoveOrderModal = async () => {
    if (!order?._id || items.length === 0) {
      toast.error("No items to move on this order.");
      return;
    }
    setMoveTargetTableId("");
    setMoveTargetSessionId("");
    setMoveTargetSeat(1);
    setIsMoveOrderOpen(true);
    await loadFloorSnapshot();
  };

  const handleConfirmShiftItem = async () => {
    if (!order?._id || !shiftTargetItem) return;
    const qtyToMove = Math.max(
      1,
      Math.min(Math.max(1, Number(shiftTargetItem.qty) || 1), Number(shiftQty) || 1),
    );
    if (shiftTab === "OTHER_TABLE" && !shiftTargetTableId) {
      toast.error("Please select a target table.");
      return;
    }

    setIsShiftingItem(true);
    try {
      const payload = {
        sourceOrderId: order._id,
        itemId: shiftTargetItem._id || undefined,
        cartId: shiftTargetItem.cartId || undefined,
        qtyToMove,
        mode:
          shiftTab === "OTHER_TABLE" && shiftLinkOverflow
            ? "LINK_OVERFLOW_TABLE"
            : shiftTab === "SAME_TABLE"
              ? "SAME_SESSION"
              : "MOVE_TO_SESSION",
        targetSessionId:
          shiftTab === "SAME_TABLE"
            ? sessionId || undefined
            : shiftTargetSessionId || undefined,
        targetTableId:
          shiftTab === "OTHER_TABLE"
            ? shiftTargetTableId || undefined
            : undefined,
        targetSeatNumber:
          shiftTargetSeat == null ? null : Number(shiftTargetSeat),
      };

      const res = await fetchFn("/api/orders/shift-item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.message || "Failed to shift item");
        return;
      }

      toast.success(json.message || "Item shifted successfully");
      setShiftTargetItem(null);
      onOrderUpdated?.(json.data?.sourceOrder || null);
    } catch {
      toast.error("Failed to shift item");
    } finally {
      setIsShiftingItem(false);
    }
  };

  const handleConfirmMoveOrder = async () => {
    if (!order?._id || !moveTargetTableId) {
      toast.error("Select a target table.");
      return;
    }
    const itemsToMove = items.filter((it) => {
      const seatNo = normalizeSeatNumber(it.seatNumber ?? it.seat);
      return !(
        isSeatSettled(order.paymentSplits, seatNo, order) ||
        isSeatReleased(order.releasedSeats, seatNo)
      );
    });
    if (itemsToMove.length === 0) {
      toast.error("No unsettled items left to move.");
      return;
    }

    setIsMovingOrder(true);
    try {
      let targetSessId = moveTargetSessionId || "";
      let latestSourceOrder = null;
      for (const item of itemsToMove) {
        const res = await fetchFn("/api/orders/shift-item", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceOrderId: order._id,
            itemId: item._id || undefined,
            cartId: item.cartId || undefined,
            qtyToMove: Math.max(1, Number(item.qty) || 1),
            mode: "MOVE_TO_SESSION",
            targetTableId: moveTargetTableId,
            targetSessionId: targetSessId || undefined,
            targetSeatNumber:
              moveTargetSeat == null
                ? null
                : normalizeSeatNumber(moveTargetSeat),
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          toast.error(json.message || `Failed moving ${item.name || "item"}`);
          return;
        }
        if (json.data?.sourceOrder) {
          latestSourceOrder = json.data.sourceOrder;
        }
        if (!targetSessId && json.data?.targetSessionId) {
          targetSessId = String(json.data.targetSessionId);
        }
      }

      toast.success(
        `Moved ${itemsToMove.length} item(s) to the selected table`,
      );
      setIsMoveOrderOpen(false);
      onOrderUpdated?.(latestSourceOrder);
      onClose?.();
    } catch {
      toast.error("Failed to move order");
    } finally {
      setIsMovingOrder(false);
    }
  };

  if (!open || !order) return null;

  const subTotal = Number(order.subTotal || 0);
  const discountTotal = Number(order.discountTotal || 0);
  const taxTotal = Number(order.taxTotal || 0);
  const grandTotal =
    (Number(order.totalAmount) || 0) + (Number(order.tipAmount) || 0);
  const taxableBase = Math.max(0, subTotal - discountTotal);
  const hstRate =
    taxableBase > 0 && taxTotal > 0
      ? Math.round((taxTotal / taxableBase) * 1000) / 10
      : null;

  const seatCount = Math.max(...sessionSeatNumbers, Number(order?.guestCount || 1));

  return (
    <>
      <div
        className="fixed inset-0 z-[55] bg-black/30 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div
        className="fixed top-0 bottom-0 right-0 z-[60] flex w-full max-w-[420px] xl:max-w-[460px] flex-col border-l border-border bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — matching Order page cart panel */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface p-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative shrink-0">
              <ShoppingCart className="h-5 w-5 text-foreground" />
              {totalQty > 0 ? (
                <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold leading-none text-white">
                  {totalQty}
                </span>
              ) : null}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-black text-foreground">
                Order #{order.orderNumber}
              </h2>
              <p className="truncate text-[11px] font-semibold text-muted-foreground">
                {getOrderLocationLabel(order)}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {items.length > 0 ? (
              <button
                type="button"
                onClick={openMoveOrderModal}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                title="Move entire order to another table or party"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Move Order</span>
              </button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8 rounded-md border border-zinc-400 bg-destructive text-white hover:bg-destructive-hover hover:text-white"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body — Seat accordions with Shift buttons */}
        <div className="flex-1 overflow-y-auto bg-surface-muted p-3 custom-scrollbar space-y-2.5">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-zinc-400">
              <p className="text-sm font-bold text-foreground">No items left</p>
              <p className="mt-1 text-xs font-semibold">
                All items have been shifted from this order.
              </p>
            </div>
          ) : (
            seatGroups.map((group) => {
              const key =
                group.seatNumber == null ? "table" : String(group.seatNumber);
              const isOpen = openSeats[key] !== false;
              const style = getSeatAccordionStyle(group.seatNumber);
              const groupQty = group.items.reduce(
                (s, i) => s + Math.max(1, Number(i?.qty) || 1),
                0,
              );
              const settled = isSeatSettled(
                order.paymentSplits,
                group.seatNumber,
                order,
              );
              const released = isSeatReleased(
                order.releasedSeats,
                group.seatNumber,
              );

              return (
                <div
                  key={key}
                  className="overflow-hidden rounded-xl border border-zinc-200/80 shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => toggleSeatSection(group.seatNumber)}
                    className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left ${style.header}`}
                  >
                    <span className="text-sm font-black tracking-wide">
                      {formatSeatAccordionLabel(group.seatNumber)}
                      {released && settled ? (
                        <span className="ml-2 text-[10px] font-extrabold uppercase tracking-wider opacity-90">
                          Released
                        </span>
                      ) : settled ? (
                        <span className="ml-2 text-[10px] font-extrabold uppercase tracking-wider opacity-90">
                          Paid
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span
                        className={`flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-black ${style.badge}`}
                      >
                        {groupQty}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-5 w-5 opacity-90" />
                      ) : (
                        <ChevronDown className="h-5 w-5 opacity-90" />
                      )}
                    </span>
                  </button>

                  {isOpen ? (
                    <div className="space-y-2 bg-zinc-50/80 p-2.5">
                      {group.items.map((item, idx) => (
                        <div
                          key={item._id || item.cartId || `${key}-${idx}`}
                          className="rounded-xl border border-border bg-surface p-3 shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold text-foreground leading-snug">
                                {item.productCode ? (
                                  <span className="mr-1 text-primary">
                                    {item.productCode}
                                  </span>
                                ) : null}
                                {item.name}
                              </p>
                              {item.size && item.size !== "Standard" ? (
                                <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                                  Size: {item.size}
                                </p>
                              ) : null}
                            </div>
                            <span className="shrink-0 text-sm font-black tabular-nums text-foreground">
                              ${getItemLineTotal(item).toFixed(2)}
                            </span>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 text-xs font-bold text-zinc-700">
                              Qty: {item.qty}
                            </span>

                            <button
                              type="button"
                              disabled={settled}
                              onClick={() => openShiftItemModal(item)}
                              title={
                                settled
                                  ? "Cannot shift item from a paid seat"
                                  : "Shift item to another seat or table"
                              }
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                              <span>{settled ? "Paid" : "Shift"}</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        {/* Footer — Totals + Close */}
        <div className="shrink-0 border-t border-border bg-surface px-4 pb-4 pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
          <div className="mb-3 space-y-1">
            <div className="flex justify-between text-sm font-semibold text-muted-foreground">
              <span>Subtotal</span>
              <span className="text-foreground">${subTotal.toFixed(2)}</span>
            </div>
            {discountTotal > 0 ? (
              <div className="flex justify-between text-sm font-semibold text-emerald-600">
                <span>Discount</span>
                <span>−${discountTotal.toFixed(2)}</span>
              </div>
            ) : null}
            <div className="flex justify-between text-sm font-semibold text-muted-foreground">
              <span>{hstRate ? `HST (${hstRate}%)` : "HST"}</span>
              <span className="text-foreground">${taxTotal.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-zinc-100 pt-1.5">
              <span className="text-base font-bold text-foreground">Total</span>
              <span className="text-2xl font-black leading-none text-foreground">
                ${grandTotal.toFixed(2)}
              </span>
            </div>
          </div>

          <Button
            type="button"
            onClick={onClose}
            className="h-11 w-full rounded-xl bg-primary text-sm font-bold text-white shadow-none hover:bg-primary-hover"
          >
            Close
          </Button>
        </div>
      </div>

      {/* Shift Item Modal — exact match to sales/orders/[sessionId]/page.js */}
      {shiftTargetItem && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-surface p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-foreground">
                  Shift Item: {shiftTargetItem.name}
                </h3>
                <p className="text-sm font-semibold text-muted-foreground mt-1">
                  Currently on{" "}
                  {formatSeatAccordionLabel(
                    normalizeSeatNumber(
                      shiftTargetItem.seatNumber ?? shiftTargetItem.seat,
                    ),
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShiftTargetItem(null)}
                className="p-1.5 text-zinc-400 hover:text-zinc-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {Number(shiftTargetItem.qty) > 1 && (
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface-muted px-4 py-3">
                <span className="text-sm font-bold text-zinc-700">
                  Quantity to shift (of {shiftTargetItem.qty})
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShiftQty((q) => Math.max(1, q - 1))}
                    className="h-9 w-9 rounded-lg bg-surface border border-zinc-300 text-base font-bold text-zinc-800"
                  >
                    -
                  </button>
                  <span className="w-7 text-center text-base font-black text-foreground">
                    {shiftQty}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setShiftQty((q) =>
                        Math.min(Number(shiftTargetItem.qty) || 1, q + 1),
                      )
                    }
                    className="h-9 w-9 rounded-lg bg-surface border border-zinc-300 text-base font-bold text-zinc-800"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShiftTab("SAME_TABLE");
                  setShiftTargetTableId("");
                  setShiftTargetSessionId("");
                }}
                className={`py-4 rounded-xl text-sm font-extrabold border ${
                  shiftTab === "SAME_TABLE"
                    ? "bg-primary text-white border-primary"
                    : "bg-surface-muted text-zinc-700 border-border"
                }`}
              >
                Same Table Seat
              </button>
              <button
                type="button"
                onClick={() => {
                  setShiftTab("OTHER_TABLE");
                  if (!floorSnapshot.tables.length) loadFloorSnapshot();
                }}
                className={`py-4 rounded-lg text-xs font-extrabold border ${
                  shiftTab === "OTHER_TABLE"
                    ? "bg-primary text-white border-primary"
                    : "bg-surface-muted text-zinc-700 border-border"
                }`}
              >
                Another Table / Party
              </button>
            </div>

            {shiftTab === "SAME_TABLE" ? (
              <div className="space-y-2">
                <p className="text-xs font-bold text-zinc-600">
                  Select target seat:
                </p>
                <div className="flex flex-wrap gap-2">
                  {[null, ...sessionSeatNumbers].map((seatNo) => {
                    const isCurrent =
                      normalizeSeatNumber(
                        shiftTargetItem.seatNumber ?? shiftTargetItem.seat,
                      ) === seatNo;
                    const isSettledOrReleased =
                      isSeatSettled(order.paymentSplits, seatNo, order) ||
                      isSeatReleased(order.releasedSeats, seatNo);
                    const disabled = isCurrent || isSettledOrReleased;
                    const selected = shiftTargetSeat === seatNo;
                    return (
                      <button
                        key={seatNo == null ? "table" : seatNo}
                        type="button"
                        disabled={disabled}
                        onClick={() => setShiftTargetSeat(seatNo)}
                        className={`px-5 py-3 rounded-lg text-[14px] font-bold border transition-colors ${
                          disabled
                            ? "bg-zinc-100 text-zinc-400 border-border cursor-not-allowed"
                            : selected
                              ? "bg-indigo-600 text-white border-indigo-700"
                              : "bg-surface text-zinc-800 border-zinc-300 hover:bg-surface-muted"
                        }`}
                      >
                        {formatSeatAccordionLabel(seatNo)}
                        {isCurrent
                          ? " (Current)"
                          : isSettledOrReleased
                            ? " (Paid)"
                            : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {isLoadingFloor ? (
                  <div className="flex items-center justify-center py-6 text-muted-foreground text-xs font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Loading floor tables...
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-zinc-600">
                        Select target table:
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {floorSnapshot.tables.map((t) => {
                          const tblId = getTableId(t);
                          const tblSessions = getSessionsForTable(tblId);
                          const freeSeats = Array.isArray(t.freeSeats)
                            ? t.freeSeats
                            : [];
                          const isSelected = shiftTargetTableId === tblId;
                          return (
                            <button
                              key={tblId}
                              type="button"
                              onClick={() => {
                                setShiftTargetTableId(tblId);
                                const otherSess = tblSessions.find(
                                  (s) => getSessionId(s) !== String(sessionId),
                                );
                                setShiftTargetSessionId(
                                  otherSess ? getSessionId(otherSess) : "",
                                );
                                setShiftLinkOverflow(false);
                                setShiftTargetSeat(
                                  freeSeats[0] ??
                                    (otherSess?.occupiedSeats?.[0] ?? 1),
                                );
                              }}
                              className={`p-3 rounded-lg border-2 text-left transition-colors ${
                                isSelected
                                  ? "border-indigo-600 bg-indigo-50"
                                  : "border-border bg-surface hover:bg-surface-muted"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-foreground">
                                  {t.tableNumber}
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-1.5 py-1 rounded ${
                                    tblSessions.length > 0
                                      ? "bg-primary-soft text-orange-800"
                                      : "bg-emerald-100 text-emerald-800"
                                  }`}
                                >
                                  {tblSessions.length > 0
                                    ? `${tblSessions.length} Open`
                                    : "Empty"}
                                </span>
                              </div>
                              <p className="text-[11px] font-semibold text-muted-foreground mt-1">
                                {freeSeats.length} of {t.seats} seats free
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {shiftTargetTableId && (
                      <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-2.5">
                        {(() => {
                          const tbl = floorSnapshot.tables.find(
                            (t) => getTableId(t) === shiftTargetTableId,
                          );
                          const tblSessions = getSessionsForTable(
                            shiftTargetTableId,
                            { excludeCurrent: true },
                          );
                          const freeSeats = Array.isArray(tbl?.freeSeats)
                            ? tbl.freeSeats
                            : [];
                          const chosenSess = tblSessions.find(
                            (s) => getSessionId(s) === shiftTargetSessionId,
                          );
                          const seatOptions = chosenSess
                            ? Array.isArray(chosenSess.occupiedSeats) &&
                              chosenSess.occupiedSeats.length > 0
                              ? [null, ...chosenSess.occupiedSeats]
                              : [
                                  null,
                                  ...Array.from(
                                    {
                                      length: Math.max(
                                        1,
                                        chosenSess.guestCount || 1,
                                      ),
                                    },
                                    (_, i) => i + 1,
                                  ),
                                ]
                            : freeSeats.length > 0
                              ? freeSeats
                              : Array.from(
                                  { length: Math.max(1, tbl?.seats || 1) },
                                  (_, i) => i + 1,
                                );

                          return (
                            <>
                              {tblSessions.length > 0 && (
                                <div className="space-y-1">
                                  <p className="text-[12px] font-bold text-zinc-600">
                                    Target party / new order:
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {tblSessions.map((s, idx) => (
                                      <button
                                        key={getSessionId(s)}
                                        type="button"
                                        onClick={() => {
                                          setShiftTargetSessionId(
                                            getSessionId(s),
                                          );
                                          setShiftLinkOverflow(false);
                                        }}
                                        className={`px-5 py-2 rounded text-[13px] font-bold border ${
                                          shiftTargetSessionId ===
                                          getSessionId(s)
                                            ? "bg-indigo-600 text-white border-indigo-700"
                                            : "bg-surface text-zinc-800 border-zinc-300"
                                        }`}
                                      >
                                        Party {idx + 1}{" "}
                                        {s.orderNumber
                                          ? `#${s.orderNumber}`
                                          : ""}
                                      </button>
                                    ))}
                                    {freeSeats.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setShiftTargetSessionId("");
                                          setShiftLinkOverflow(false);
                                          setShiftTargetSeat(freeSeats[0]);
                                        }}
                                        className={`px-5 py-2 rounded text-[11px] font-bold border ${
                                          !shiftTargetSessionId &&
                                          !shiftLinkOverflow
                                            ? "bg-emerald-600 text-white border-emerald-700"
                                            : "bg-surface text-emerald-800 border-emerald-300"
                                        }`}
                                      >
                                        + New Order (Empty Seat)
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}

                              {!shiftTargetSessionId && freeSeats.length > 0 && (
                                <label className="flex items-center gap-2 text-xs font-bold text-zinc-800 cursor-pointer pt-1">
                                  <input
                                    type="checkbox"
                                    checked={shiftLinkOverflow}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setShiftLinkOverflow(checked);
                                      if (checked) {
                                        setShiftTargetSeat(
                                          Math.max(
                                            ...sessionSeatNumbers,
                                            seatCount,
                                          ) + 1,
                                        );
                                      } else {
                                        setShiftTargetSeat(freeSeats[0] ?? 1);
                                      }
                                    }}
                                  />
                                  <span>
                                    Link as overflow seat (keep same Order #
                                    {order?.orderNumber || ""})
                                  </span>
                                </label>
                              )}

                              {!shiftLinkOverflow && (
                                <div className="space-y-1">
                                  <p className="text-[11px] font-bold text-zinc-600">
                                    Target seat:
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {seatOptions.map((sNo) => (
                                      <button
                                        key={sNo == null ? "table" : sNo}
                                        type="button"
                                        onClick={() => setShiftTargetSeat(sNo)}
                                        className={`px-5 py-2 rounded text-sm font-bold border ${
                                          shiftTargetSeat === sNo
                                            ? "bg-indigo-600 text-white border-indigo-700"
                                            : "bg-surface text-zinc-800 border-zinc-300"
                                        }`}
                                      >
                                        {formatSeatAccordionLabel(sNo)}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShiftTargetItem(null)}
                className="flex-1 h-11 font-bold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isShiftingItem}
                onClick={handleConfirmShiftItem}
                className="flex-1 h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                {isShiftingItem ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "Confirm Shift"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Move Whole Order Modal — exact match to sales/orders/[sessionId]/page.js */}
      {isMoveOrderOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-surface p-6 shadow-xl space-y-5 max-h-[95vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-foreground">
                  Move Order{" "}
                  {order?.orderNumber ? `#${order.orderNumber}` : ""}
                </h3>
                <p className="text-sm font-semibold text-muted-foreground mt-1">
                  Move all unsettled items to another table, seat, or open
                  order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMoveOrderOpen(false)}
                className="p-2 border rounded text-white bg-destructive hover:text-zinc-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isLoadingFloor ? (
              <div className="flex justify-center py-6">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 max-h-70 overflow-y-auto pr-1">
                  {floorSnapshot.tables.map((t) => {
                    const tblId = getTableId(t);
                    const tblSessions = getSessionsForTable(tblId);
                    const freeSeats = Array.isArray(t.freeSeats)
                      ? t.freeSeats
                      : [];
                    const isSelected = moveTargetTableId === tblId;
                    return (
                      <button
                        key={tblId}
                        type="button"
                        onClick={() => {
                          setMoveTargetTableId(tblId);
                          const otherSess = tblSessions.find(
                            (s) => getSessionId(s) !== String(sessionId),
                          );
                          setMoveTargetSessionId(
                            otherSess ? getSessionId(otherSess) : "",
                          );
                          setMoveTargetSeat(
                            freeSeats[0] ??
                              (otherSess?.occupiedSeats?.[0] ?? 1),
                          );
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          isSelected
                            ? "border-indigo-600 bg-indigo-50"
                            : "border-border bg-surface hover:bg-surface-muted"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[13px] font-black text-foreground">
                            {t.tableNumber}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-1.5 py-1 rounded ${
                              tblSessions.length > 0
                                ? "bg-primary-soft text-orange-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {tblSessions.length > 0
                              ? `${tblSessions.length} Open`
                              : "Empty"}
                          </span>
                        </div>
                        <p className="text-[12px] font-semibold text-muted-foreground mt-0.5">
                          {freeSeats.length} of {t.seats} seats free
                        </p>
                      </button>
                    );
                  })}
                </div>

                {moveTargetTableId &&
                  (() => {
                    const tbl = floorSnapshot.tables.find(
                      (t) => getTableId(t) === moveTargetTableId,
                    );
                    const tblSessions = getSessionsForTable(moveTargetTableId, {
                      excludeCurrent: true,
                    });
                    const freeSeats = Array.isArray(tbl?.freeSeats)
                      ? tbl.freeSeats
                      : [];
                    const chosenSess = tblSessions.find(
                      (s) => getSessionId(s) === moveTargetSessionId,
                    );
                    const seatOptions = chosenSess
                      ? Array.isArray(chosenSess.occupiedSeats) &&
                        chosenSess.occupiedSeats.length > 0
                        ? [null, ...chosenSess.occupiedSeats]
                        : [
                            null,
                            ...Array.from(
                              {
                                length: Math.max(
                                  1,
                                  chosenSess.guestCount || 1,
                                ),
                              },
                              (_, i) => i + 1,
                            ),
                          ]
                      : freeSeats.length > 0
                        ? freeSeats
                        : Array.from(
                            { length: Math.max(1, tbl?.seats || 1) },
                            (_, i) => i + 1,
                          );

                    return (
                      <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-3">
                        {tblSessions.length > 0 && (
                          <div className="space-y-1">
                            <p className="text-[13px] font-bold text-zinc-600">
                              Target Order / Party:
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {tblSessions.map((s, idx) => (
                                <button
                                  key={getSessionId(s)}
                                  type="button"
                                  onClick={() => {
                                    setMoveTargetSessionId(getSessionId(s));
                                    setMoveTargetSeat(
                                      s.occupiedSeats?.[0] ?? null,
                                    );
                                  }}
                                  className={`px-4 py-2 rounded-lg text-[12px] font-bold border ${
                                    moveTargetSessionId === getSessionId(s)
                                      ? "bg-primary text-white border-orange-700"
                                      : "bg-surface text-zinc-800 border-zinc-300"
                                  }`}
                                >
                                  Party {idx + 1}
                                  {s.orderNumber ? ` (#${s.orderNumber})` : ""}
                                </button>
                              ))}
                              {freeSeats.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMoveTargetSessionId("");
                                    setMoveTargetSeat(freeSeats[0]);
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                    !moveTargetSessionId
                                      ? "bg-primary text-white border-orange-700"
                                      : "bg-surface text-black border-2 border-gray-500"
                                  }`}
                                >
                                  New Order (Free Seat)
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="space-y-1">
                          <p className="text-[12px] font-bold text-zinc-600">
                            Target Seat:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {seatOptions.map((sNo) => (
                              <button
                                key={sNo == null ? "table" : sNo}
                                type="button"
                                onClick={() => setMoveTargetSeat(sNo)}
                                className={`px-3 py-2 rounded-lg text-[12px] font-bold border ${
                                  moveTargetSeat === sNo
                                    ? "bg-primary text-white border-orange-700"
                                    : "bg-surface text-zinc-800 border-zinc-300"
                                }`}
                              >
                                {formatSeatAccordionLabel(sNo)}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsMoveOrderOpen(false)}
                className="flex-1 h-12 text-base font-bold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isMovingOrder || !moveTargetTableId}
                onClick={handleConfirmMoveOrder}
                className="flex-1 h-12 text-base bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                {isMovingOrder ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  "Move Order"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
