"use client";

import React, { useMemo } from "react";
import { Plus, Minus, X, CheckCircle2, AlertCircle, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { computeItemSplitGroupTotals } from "@/lib/orders/seatHelpers";
import { getItemLineTotal } from "@/utils/productChoices";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function getOrderItemId(item, idx) {
  if (item?._id != null && String(item._id) !== "") return String(item._id);
  if (item?.cartId != null && String(item.cartId) !== "") return String(item.cartId);
  return null;
}

function refMatchesItem(ref, itemId, itemIndex) {
  if (!ref) return false;
  if (itemId != null && ref.itemId != null && String(ref.itemId) === itemId) {
    return true;
  }
  if (ref.itemIndex != null && Number(ref.itemIndex) === itemIndex) {
    return true;
  }
  return false;
}

export function getUnassignedItemUnitsCount(orderItems = [], groups = []) {
  const items = Array.isArray(orderItems) ? orderItems : [];
  let unassigned = 0;
  items.forEach((item, idx) => {
    const totalQty = Math.max(1, Number(item?.qty ?? item?.quantity) || 1);
    const itemId = getOrderItemId(item, idx);
    const assigned = (Array.isArray(groups) ? groups : []).reduce((sum, g) => {
      const ref = (g?.itemRefs || []).find((r) =>
        refMatchesItem(r, itemId, idx),
      );
      return sum + Math.max(0, Math.floor(Number(ref?.qty) || 0));
    }, 0);
    unassigned += Math.max(0, totalQty - assigned);
  });
  return unassigned;
}

export default function ItemSplitPicker({
  order,
  groups = [],
  onChangeGroups,
  totalDue = null,
  addLabel = "Add Bill",
  maxGroups = 12,
  activeGroupId = null,
  onSelectGroup = null,
  compact = false,
}) {
  const items = useMemo(
    () => (Array.isArray(order?.items) ? order.items : []),
    [order],
  );

  const groupTotals = useMemo(
    () => computeItemSplitGroupTotals(order, groups, totalDue),
    [order, groups, totalDue],
  );

  const totalsByGroupId = useMemo(() => {
    const map = new Map();
    for (const gt of groupTotals) {
      map.set(gt.id, gt);
    }
    return map;
  }, [groupTotals]);

  const unassignedTotal = useMemo(
    () => getUnassignedItemUnitsCount(items, groups),
    [items, groups],
  );

  const getAssignedQty = (group, itemId, itemIndex) => {
    const ref = (group?.itemRefs || []).find((r) =>
      refMatchesItem(r, itemId, itemIndex),
    );
    return Math.max(0, Math.floor(Number(ref?.qty) || 0));
  };

  const getItemUnassignedQty = (item, itemIndex) => {
    const totalQty = Math.max(1, Number(item?.qty ?? item?.quantity) || 1);
    const itemId = getOrderItemId(item, itemIndex);
    const assigned = groups.reduce(
      (sum, g) => sum + getAssignedQty(g, itemId, itemIndex),
      0,
    );
    return Math.max(0, totalQty - assigned);
  };

  const setGroupItemQty = (targetGroupId, item, itemIndex, nextQty) => {
    const itemId = getOrderItemId(item, itemIndex);
    const clamped = Math.max(0, Math.floor(Number(nextQty) || 0));
    const nextGroups = groups.map((g) => {
      if (g.id !== targetGroupId) return g;
      const filtered = (g.itemRefs || []).filter(
        (r) => !refMatchesItem(r, itemId, itemIndex),
      );
      if (clamped > 0) {
        filtered.push({ itemId, itemIndex, qty: clamped });
      }
      return { ...g, itemRefs: filtered };
    });
    onChangeGroups(nextGroups);
  };

  const handleToggleSingleQtyItem = (targetGroupId, item, itemIndex) => {
    const itemId = getOrderItemId(item, itemIndex);
    const targetGroup = groups.find((g) => g.id === targetGroupId);
    const currentQty = getAssignedQty(targetGroup, itemId, itemIndex);

    // If already assigned to this group, unassign it; otherwise move it here.
    const nextGroups = groups.map((g) => {
      const filtered = (g.itemRefs || []).filter(
        (r) => !refMatchesItem(r, itemId, itemIndex),
      );
      if (g.id === targetGroupId && currentQty === 0) {
        filtered.push({ itemId, itemIndex, qty: 1 });
      }
      return { ...g, itemRefs: filtered };
    });
    onChangeGroups(nextGroups);
  };

  const handleAssignRemainingToGroup = (targetGroupId) => {
    const nextGroups = groups.map((g) => {
      if (g.id !== targetGroupId) return g;
      const nextRefs = [...(g.itemRefs || [])];
      items.forEach((item, idx) => {
        const rem = getItemUnassignedQty(item, idx);
        if (rem <= 0) return;
        const itemId = getOrderItemId(item, idx);
        const existingIdx = nextRefs.findIndex((r) =>
          refMatchesItem(r, itemId, idx),
        );
        if (existingIdx >= 0) {
          nextRefs[existingIdx] = {
            ...nextRefs[existingIdx],
            qty: nextRefs[existingIdx].qty + rem,
          };
        } else {
          nextRefs.push({ itemId, itemIndex: idx, qty: rem });
        }
      });
      return { ...g, itemRefs: nextRefs };
    });
    onChangeGroups(nextGroups);
  };

  const handleAddGroup = () => {
    if (groups.length >= maxGroups) return;
    const nextNum = groups.length + 1;
    const newGroup = {
      id: `item-bill-${Date.now()}-${nextNum}`,
      name: `Seat ${nextNum}`,
      itemRefs: [],
    };
    onChangeGroups([...groups, newGroup]);
  };

  const handleRemoveGroup = (groupId) => {
    if (groups.length <= 2) return;
    onChangeGroups(groups.filter((g) => g.id !== groupId));
  };

  const handleRenameGroup = (groupId, nextName) => {
    onChangeGroups(
      groups.map((g) => (g.id === groupId ? { ...g, name: nextName } : g)),
    );
  };

  return (
    <div className="space-y-3">
      {/* Bill / Payer Groups Header */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            Bills ({groups.length})
          </span>
          {groups.length < maxGroups && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddGroup}
              className="h-9 px-3.5 text-xs sm:text-sm font-bold border-dashed border-zinc-300 rounded-xl"
            >
              <UserPlus className="w-4 h-4 mr-1.5" />
              {addLabel}
            </Button>
          )}
        </div>

        <div className={`grid gap-2.5 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2"}`}>
          {groups.map((g, idx) => {
            const gt = totalsByGroupId.get(g.id);
            const totalAmt = round2(gt?.totalAmount || 0);
            const itemCount = (g.itemRefs || []).reduce(
              (s, r) => s + (Number(r.qty) || 0),
              0,
            );
            const isActive = activeGroupId != null && activeGroupId === g.id;
            return (
              <div
                key={g.id}
                onClick={onSelectGroup ? () => onSelectGroup(g.id) : undefined}
                className={`rounded-xl border-2 p-3 transition-colors ${
                  onSelectGroup ? "cursor-pointer" : ""
                } ${
                  isActive
                    ? "border-primary bg-orange-50/40"
                    : "border-border bg-zinc-50/60 hover:border-zinc-300"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-xs font-black text-white">
                    S{idx + 1}
                  </span>
                  {compact ? (
                    <span className="flex-1 min-w-0 truncate text-sm font-extrabold text-foreground">
                      {String(g.name || "").trim() || `Seat ${idx + 1}`}
                    </span>
                  ) : (
                    <Input
                      type="text"
                      value={g.name}
                      onChange={(e) => handleRenameGroup(g.id, e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      placeholder={`Seat ${idx + 1}`}
                      className="h-10 px-3 text-sm font-bold bg-surface rounded-xl flex-1 min-w-0"
                    />
                  )}
                  {groups.length > 2 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveGroup(g.id);
                      }}
                      aria-label={`Remove ${g.name || `Seat ${idx + 1}`}`}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-red-600 hover:bg-destructive-soft shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between text-xs font-bold px-0.5">
                  <span className="text-muted-foreground">
                    {itemCount} {itemCount === 1 ? "item" : "items"}
                  </span>
                  <span className="text-sm font-black text-foreground tabular-nums">
                    ${totalAmt.toFixed(2)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Unassigned Banner */}
      {unassignedTotal > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {unassignedTotal} unassigned {unassignedTotal === 1 ? "item" : "items"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-md font-semibold text-amber-700">
              All Food Items Go to:
            </span>
            {groups.map((g, idx) => (
              <button
                key={g.id}
                type="button"
                onClick={() => handleAssignRemainingToGroup(g.id)}
                className="h-9 px-3.5 rounded-lg bg-surface border border-amber-300 text-xs font-bold text-amber-900 hover:bg-amber-100 transition-colors"
              >
                {g.name?.trim() || `Seat ${idx + 1}`}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-700">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>All items assigned</span>
        </div>
      )}

      {/* Order Items Assignment List */}
      <div className="space-y-2.5">
        {items.map((item, idx) => {
          const totalQty = Math.max(1, Number(item?.qty ?? item?.quantity) || 1);
          const itemId = getOrderItemId(item, idx);
          const lineTotal = round2(getItemLineTotal(item));
          const unitPrice = round2(totalQty > 0 ? lineTotal / totalQty : lineTotal);
          const remQty = getItemUnassignedQty(item, idx);

          return (
            <div
              key={itemId ? `${itemId}-${idx}` : `item-${idx}`}
              className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-foreground truncate">
                    {totalQty > 1 ? `${totalQty}× ` : ""}
                    {item.name || "Item"}
                  </div>
                  <div className="text-xs font-medium text-muted-foreground mt-0.5">
                    ${unitPrice.toFixed(2)} each
                    {totalQty > 1 ? ` · $${lineTotal.toFixed(2)} total` : ""}
                    {remQty > 0 && (
                      <span className="ml-1.5 text-amber-600 font-semibold">
                        ({remQty} left)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {totalQty === 1 ? (
                <div className="flex flex-wrap gap-2">
                  {groups.map((g, gIdx) => {
                    const assigned = getAssignedQty(g, itemId, idx) > 0;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => handleToggleSingleQtyItem(g.id, item, idx)}
                        className={`h-10 px-4 rounded-xl text-sm font-bold border transition-colors ${
                          assigned
                            ? "border-primary bg-primary text-white shadow-sm"
                            : "border-border bg-surface-muted text-zinc-700 hover:bg-surface-muted"
                        }`}
                      >
                        S{gIdx + 1}
                        {g.name?.trim() && g.name.trim() !== `Seat ${gIdx + 1}`
                          ? ` · ${g.name.trim()}`
                          : ""}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {groups.map((g, gIdx) => {
                    const assigned = getAssignedQty(g, itemId, idx);
                    return (
                      <div
                        key={g.id}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-sm font-bold ${
                          assigned > 0
                            ? "border-orange-400 bg-primary-soft text-orange-900"
                            : "border-border bg-surface-muted text-zinc-600"
                        }`}
                      >
                        <span className="px-1">S{gIdx + 1}</span>
                        <button
                          type="button"
                          disabled={assigned <= 0}
                          onClick={() =>
                            setGroupItemQty(g.id, item, idx, assigned - 1)
                          }
                          aria-label={`Decrease S${gIdx + 1} quantity`}
                          className="h-8 w-8 rounded-lg flex items-center justify-center bg-surface border border-border text-zinc-700 disabled:opacity-35 hover:bg-surface-muted"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-7 text-center text-sm tabular-nums">
                          {assigned}
                        </span>
                        <button
                          type="button"
                          disabled={remQty <= 0}
                          onClick={() =>
                            setGroupItemQty(g.id, item, idx, assigned + 1)
                          }
                          aria-label={`Increase S${gIdx + 1} quantity`}
                          className="h-8 w-8 rounded-lg flex items-center justify-center bg-surface border border-border text-zinc-700 disabled:opacity-35 hover:bg-surface-muted"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
