"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  ArrowRight,
  Lock,
  Mail,
  Check,
  Store,
  Clock,
  CalendarDays,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { useCart } from "@/context/CartContext";
import { useRestaurantPublic } from "@/context/RestaurantPublicContext";
import { publicApiBase } from "@/lib/public/clientConfig";
import { cn } from "@/lib/utils";
import {
  getProductChoiceDetailLines,
  getCustomDataDetailLines,
  getAddonChoiceDetailLines,
  getDressingDetailLines,
  getItemLineTotal,
  getItemChoiceTotal,
  groupOrderItemsForDisplay,
  normalizeChoiceSelections,
  normalizeCustomDataSelections,
  normalizeDressingSelections,
  formatChoiceLabelWithQty,
} from "@/utils/productChoices";
import { buildModifiedRequestRemark } from "@/utils/modifiedRequestRemark";
import { countryCodes } from "@/utils/countryCodes";
import {
  getOfferDetailLines,
  isOfferItem,
} from "@/utils/offerDetails";
import {
  getRestaurantTimezone,
  todayRestaurantISO,
} from "@/lib/restaurantTime";
import { getTodayRestaurantHours } from "@/lib/public/restaurantHours";

function toDateOnly(value) {
  if (!value) return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  try {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

function formatDateLabel(iso) {
  try {
    return new Date(`${iso}T12:00:00`).toLocaleDateString("en-CA", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

/** Midday probe so weekday resolves correctly in the restaurant timezone. */
function dateProbeFromISO(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return new Date();
  return new Date(`${iso}T12:00:00`);
}

function formatSlotLabel(hours, minutes) {
  const period = hours >= 12 ? "PM" : "AM";
  const h12 = hours % 12 || 12;
  return `${h12}:${String(minutes).padStart(2, "0")} ${period}`;
}

function buildDaySlots(dayHours) {
  if (dayHours?.closed) return [];
  const openRaw = String(dayHours?.open || "09:00");
  const closeRaw = String(dayHours?.close || "22:00");
  const parseMin = (t) => {
    const m = String(t).match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  let openMin = parseMin(openRaw) ?? 9 * 60;
  let closeMin = parseMin(closeRaw) ?? 22 * 60;
  if (dayHours?.is24Hours) {
    openMin = 0;
    closeMin = 23 * 60 + 45;
  } else {
    // Online ordering opens 30 min after open and closes 30 min before close.
    openMin = openMin + 30;
    closeMin = closeMin - 30;
    if (openMin > closeMin) return [];
  }
  const aligned = Math.ceil(openMin / 15) * 15;
  const slots = [];
  for (let mins = aligned; mins <= closeMin; mins += 15) {
    const hours = Math.floor(mins / 60);
    const minutes = mins % 60;
    if (hours > 23) break;
    const value = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
    slots.push({ value, label: formatSlotLabel(hours, minutes) });
  }
  return slots;
}

function formatChoiceChipLabel(choice) {
  const base = formatChoiceLabelWithQty(choice?.name, choice?.qty || 1);
  const linePrice =
    Math.round((Number(choice?.price) || 0) * (Number(choice?.qty) || 1) * 100) /
    100;
  return linePrice > 0 ? `${base} (+$${linePrice.toFixed(2)})` : base;
}

function LineSelectionChips({ item, includeHiddenDressing = true }) {
  const customDataGroups = normalizeCustomDataSelections(
    item?.customDataSelections,
  );
  const choiceGroups = normalizeChoiceSelections(item?.choiceSelections);
  const addonChoiceGroups = normalizeChoiceSelections(
    item?.addonChoiceSelections,
  );
  const dressingGroups = normalizeDressingSelections(item?.dressingSelections);
  if (
    !customDataGroups.length &&
    !choiceGroups.length &&
    !addonChoiceGroups.length &&
    !dressingGroups.length
  ) {
    return null;
  }

  return (
    <div className="mt-1.5 space-y-1 border-l-2 border-primary/35 pl-2.5">
      {customDataGroups.map((grp) => (
        <div key={`c-custom-${grp.name}`} className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--customer-ink)]">
            {grp.name}
          </p>
          <div className="flex flex-wrap gap-1">
            {grp.subChoices.map((choice) => (
              <span
                key={`${grp.name}-${choice}`}
                className="inline-flex items-center rounded-full border border-violet-100 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800"
              >
                {choice}
              </span>
            ))}
          </div>
        </div>
      ))}

      {choiceGroups.map((grp) => (
        <div key={`c-choice-${grp.name}`} className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--customer-ink)]">
            {grp.name}
          </p>
          <div className="flex flex-wrap gap-1">
            {grp.subChoices.map((choice) => (
              <span
                key={`${grp.name}-${choice.name}-${choice.subOption || ""}`}
                className="inline-flex items-center rounded-full border border-orange-100 bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-[var(--customer-ink)]"
              >
                {formatChoiceChipLabel(choice)}
                {choice.subOption ? ` (${choice.subOption})` : ""}
              </span>
            ))}
          </div>
        </div>
      ))}

      {addonChoiceGroups.map((grp) => (
        <div key={`c-addon-${grp.name}`} className="space-y-0.5">
          <p className="text-[10px] font-bold uppercase tracking-wide text-[var(--customer-ink)]">
            {grp.name}
          </p>
          <div className="flex flex-wrap gap-1">
            {grp.subChoices.map((choice) => (
              <span
                key={`addon-${grp.name}-${choice.name}`}
                className="inline-flex items-center rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800"
              >
                {formatChoiceChipLabel(choice)}
              </span>
            ))}
          </div>
        </div>
      ))}

      {dressingGroups.map((grp) => (
        <div key={`c-dressing-${grp.name}`} className="space-y-0.5">
          {grp.options.map((opt) => {
            const subs = includeHiddenDressing
              ? opt.subOptions || []
              : (opt.subOptions || []).filter(
                  (sub) => !/^with\s+butter$/i.test(String(sub || "").trim()),
                );
            return (
              <div
                key={`dressing-${grp.name}-${opt.name}`}
                className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[var(--customer-ink)]"
              >
                <span>
                  {subs.length > 0
                    ? `${opt.name} (${subs.join(", ")})`
                    : opt.name}
                </span>
                {Number(opt.price) > 0 ? (
                  <span className="font-bold text-emerald-700">
                    +${Number(opt.price).toFixed(2)}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function lineNoteParts(item) {
  if (isOfferItem(item)) {
    // Structured offer lines are rendered separately in the bag UI.
    return [];
  }
  const parts = [];
  if (item.size === "Extra" || item.selectedSize === "Extra") {
    if (item.parentProductName) parts.push(`Extra for ${item.parentProductName}`);
    else parts.push("Extra");
  } else if (item.selectedSize || item.size) {
    const size = item.selectedSize || item.size;
    if (!/^standard$/i.test(size)) parts.push(size);
  }
  if (item.selectedAddons?.length) parts.push(item.selectedAddons.join(", "));
  if (item.preparationStyle) parts.push(item.preparationStyle);
  for (const line of getDressingDetailLines(item)) {
    const priceSuffix =
      Number(line.price) > 0 ? ` (+$${Number(line.price).toFixed(2)})` : "";
    parts.push(`${line.label}: ${line.value}${priceSuffix}`);
  }
  for (const line of getCustomDataDetailLines(item)) {
    parts.push(`${line.label}: ${line.value}`);
  }
  // Includes optional (+$X.XX) when choice options are priced
  for (const line of getProductChoiceDetailLines(item)) {
    parts.push(`${line.label}: ${line.value}`);
  }
  for (const line of getAddonChoiceDetailLines(item)) {
    parts.push(`${line.label}: ${line.value}`);
  }
  return parts;
}

function CartLinePrice({ item }) {
  const lineTotal = getItemLineTotal(item);
  const choiceTotal = getItemChoiceTotal(item);
  const qty = Math.max(1, Number(item?.quantity ?? item?.qty) || 1);
  const hasDiscount =
    item?.originalPrice != null &&
    Number(item.originalPrice) > Number(item?.price || 0);
  const origTotal = hasDiscount
    ? Number(item.originalPrice) * qty + choiceTotal
    : 0;
  return (
    <span className="inline-flex flex-col items-start">
      <span className="text-md font-bold tabular-nums text-primary">
        ${lineTotal.toFixed(2)}
      </span>
      {hasDiscount ? (
        <span className="text-[10px] font-semibold tabular-nums text-zinc-400 line-through">
          ${origTotal.toFixed(2)}
        </span>
      ) : null}
      {item?.dayDiscount?.dayOfWeek ? (
        <span className="text-[10px] font-extrabold text-emerald-700">
          {item.dayDiscount.dayOfWeek} (
          {item.dayDiscount.shortLabel || item.dayDiscount.badge})
        </span>
      ) : null}
      {choiceTotal > 0 ? (
        <span className="text-[10px] font-semibold text-orange-600">
          incl. choices +${choiceTotal.toFixed(2)}
        </span>
      ) : null}
    </span>
  );
}

/**
 * @param {"drawer" | "menu"} mode
 * - drawer: slide-over cart (landing page / navbar)
 * - menu: sticky right sidebar on desktop + mobile drawer when `open`
 */
export default function CartDrawer({ open = false, onOpenChange, mode = "drawer" }) {
  const router = useRouter();
  const {
    cartItems,
    updateQuantity,
    updateCartItem,
    removeFromCart,
    clearCart,
    itemCount,
    displaySubtotal,
  } = useCart();
  const { restaurant, slug, refresh } = useRestaurantPublic();
  const [quote, setQuote] = useState(null);
  const [quoting, setQuoting] = useState(false);
  const [flowOpen, setFlowOpen] = useState(false);
  const [flowStep, setFlowStep] = useState(1);
  const [pendingGuest, setPendingGuest] = useState(null);
  const [placedOrder, setPlacedOrder] = useState(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [placing, setPlacing] = useState(false);
  /** Cart keys with Modified request inputs expanded */
  const [expandedModifiedRequestKeys, setExpandedModifiedRequestKeys] =
    useState(() => new Set());

  const toggleModifiedRequest = (cartKey) => {
    setExpandedModifiedRequestKeys((prev) => {
      const next = new Set(prev);
      if (next.has(cartKey)) next.delete(cartKey);
      else next.add(cartKey);
      return next;
    });
  };

  const isMenuMode = mode === "menu";
  const quoteActive = isMenuMode || open;

  const brandName = restaurant?.name || "Tasty Bites";
  const todaySlots = restaurant?.pickupSlots || [];
  const address = restaurant?.address || "";
  const todayISO = useMemo(() => todayRestaurantISO(), []);

  const cartIsOfferOnly = useMemo(() => {
    if (!cartItems.length) return false;
    return cartItems.every((item) => isOfferItem(item));
  }, [cartItems]);

  const offerMaxDate = useMemo(() => {
    let min = null;
    for (const item of cartItems) {
      if (!isOfferItem(item)) continue;
      const day = toDateOnly(item.validTo);
      if (!day) continue;
      if (!min || day < min) min = day;
    }
    return min && min >= todayISO ? min : todayISO;
  }, [cartItems, todayISO]);

  // Notes don't affect price — exclude them so typing remarks doesn't re-quote.
  const quoteSignature = useMemo(
    () =>
      cartItems
        .map(
          (item) =>
            `${item.cartKey}|${item.id}|${item.quantity}|${item.price}|${item.size || ""}|${item.selectedSize || ""}`,
        )
        .join(";"),
    [cartItems],
  );

  // Fresh slots when opening checkout (timezone / clock sensitive).
  useEffect(() => {
    if (flowOpen && flowStep === 1) {
      refresh?.();
    }
  }, [flowOpen, flowStep, refresh]);

  useEffect(() => {
    if (!quoteActive || itemCount === 0) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    async function runQuote() {
      setQuoting(true);
      try {
        const res = await fetch(`${publicApiBase(slug)}/orders/quote`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: cartItems }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Failed to calculate totals");
        }
        if (!cancelled) setQuote(json.data);
      } catch (err) {
        if (!cancelled) {
          setQuote(null);
          toast.error(err.message || "Could not calculate tax/total");
        }
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }
    runQuote();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- quote only when priced fields change
  }, [quoteActive, quoteSignature, itemCount, slug]);

  const totals = useMemo(() => {
    if (quote) {
      return {
        subTotal: quote.subTotal,
        taxTotal: quote.taxTotal,
        totalAmount: quote.totalAmount,
      };
    }
    return {
      subTotal: displaySubtotal,
      taxTotal: null,
      totalAmount: null,
    };
  }, [quote, displaySubtotal]);

  const resetFlow = () => {
    setFlowOpen(false);
    setFlowStep(1);
    setPendingGuest(null);
    setPlacedOrder(null);
    setSendingOtp(false);
    setPlacing(false);
  };

  const closeAll = () => {
    onOpenChange?.(false);
    if (flowStep === 3) {
      resetFlow();
    } else {
      setFlowOpen(false);
    }
  };

  const openCheckout = () => {
    if (itemCount === 0) {
      toast.error("Your bag is empty.");
      return;
    }
    setFlowStep(1);
    setPlacedOrder(null);
    setPendingGuest(null);
    setFlowOpen(true);
  };

  const handleCheckoutSubmit = async (data) => {
    setSendingOtp(true);
    try {
      const res = await fetch(`${publicApiBase(slug)}/orders/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: data.email,
          fullName: data.fullName,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to send verification code");
      }
      setPendingGuest(data);
      setFlowStep(2);
      if (json.data?.devOtp) {
        toast.success(`Dev OTP: ${json.data.devOtp}`);
      } else {
        toast.success("Verification code sent to your email");
      }
      return true;
    } catch (err) {
      toast.error(err.message || "Could not send verification code");
      return false;
    } finally {
      setSendingOtp(false);
    }
  };

  const handleConfirmOtp = async (otpCode) => {
    if (!pendingGuest) return;
    setPlacing(true);
    try {
      const items = cartItems.map((item) => {
        const noteWithout = String(item.noteWithout || "").trim();
        const noteAdd = String(item.noteAdd || "").trim();
        return {
          ...item,
          noteWithout,
          noteAdd,
          notes: buildModifiedRequestRemark(noteWithout, noteAdd),
        };
      });
      const res = await fetch(`${publicApiBase(slug)}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          fullName: pendingGuest.fullName,
          phone: pendingGuest.phone,
          guestCountryCode: pendingGuest.countryCode,
          email: pendingGuest.email,
          pickupTime: pendingGuest.pickupTime,
          offerFulfillmentDate: cartIsOfferOnly
            ? pendingGuest.offerFulfillmentDate || todayISO
            : undefined,
          customerNote: pendingGuest.message || "",
          otp: otpCode,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to place order");
      }
      const placed = json.data;
      const orderNumber = placed?.orderNumber;
      const bookedOfferDate =
        placed?.offerFulfillmentDate ||
        (cartIsOfferOnly && pendingGuest?.offerFulfillmentDate
          ? String(pendingGuest.offerFulfillmentDate)
          : null);
      const isUpcomingOfferBooking =
        Boolean(bookedOfferDate) &&
        String(bookedOfferDate) > String(todayISO);

      const fullPhone = `${pendingGuest.countryCode || ""}${pendingGuest.phone}`;
      const phoneOnlyDigits = String(fullPhone || placed?.contactNumber || "")
        .replace(/\D/g, "");
      try {
        sessionStorage.setItem(
          `online-thankyou-${String(orderNumber || "").replace(/^#/, "")}`,
          JSON.stringify(placed),
        );
      } catch {
        /* ignore */
      }
      clearCart();
      resetFlow();
      onOpenChange?.(false);
      toast.success(
        isUpcomingOfferBooking
          ? `Offer booked for coming date (${bookedOfferDate}). Pay at the restaurant on pickup.`
          : bookedOfferDate
            ? "Offer booked for today! Pay at the restaurant when you pick up."
            : "Order placed! Pay at the restaurant when you pick up.",
      );
      if (orderNumber) {
        router.push(
          `/thank-you/${encodeURIComponent(orderNumber)}${
            phoneOnlyDigits ? `?phone=${encodeURIComponent(phoneOnlyDigits)}` : ""
          }`,
        );
      }
    } catch (err) {
      toast.error(err.message || "Failed to place order");
    } finally {
      setPlacing(false);
    }
  };

  const handleOrderAgain = () => {
    resetFlow();
    onOpenChange?.(false);
  };

  const renderBagBody = ({ showClose }) => (
    <>
      <div className="flex items-center justify-between bg-[var(--customer-surface-low)] p-4">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-primary" />
          <h3 className="text-lg font-semibold text-[var(--customer-ink)]">Your Bag</h3>
          <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-white">
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </span>
        </div>
        {showClose ? (
          <button
            type="button"
            onClick={closeAll}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--customer-surface-container)] text-[var(--customer-ink)]"
            aria-label="Close bag"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {itemCount === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--customer-surface-container)] text-[var(--customer-muted)]">
            <ShoppingBag className="h-8 w-8" />
          </div>
          <h4 className="text-lg font-semibold text-[var(--customer-ink)]">Your bag is empty</h4>
          <p className="mt-1 text-sm text-[var(--customer-muted)]">
            Explore the menu and add items to get started.
          </p>
          {!isMenuMode ? (
            <button
              type="button"
              onClick={closeAll}
              className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white"
            >
              Browse Menu
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {groupOrderItemsForDisplay(cartItems, { includeSeatInKey: false }).map(
              (entry) => {
                const renderModifiedRequest = (item) => (
                  <div className="mt-2 space-y-2">
                    <button
                      type="button"
                      onClick={() => toggleModifiedRequest(item.cartKey)}
                      className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--customer-muted)] hover:text-[var(--customer-ink)]"
                      aria-expanded={expandedModifiedRequestKeys.has(item.cartKey)}
                      aria-controls={`cart-modified-${item.cartKey}`}
                    >
                      Modified request
                      <span
                        className={cn(
                          "inline-flex h-4 w-4 items-center justify-center rounded border",
                          expandedModifiedRequestKeys.has(item.cartKey)
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-[var(--border)]/40 bg-white text-[var(--customer-muted)]",
                        )}
                      >
                        {expandedModifiedRequestKeys.has(item.cartKey) ? (
                          <Minus className="h-3 w-3" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                      </span>
                    </button>
                    {expandedModifiedRequestKeys.has(item.cartKey) ? (
                      <div
                        id={`cart-modified-${item.cartKey}`}
                        className="space-y-2"
                      >
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`cart-note-without-${item.cartKey}`}
                            className="w-14 shrink-0 text-[12px] font-bold text-[var(--customer-ink)]"
                          >
                            Without
                          </label>
                          <input
                            id={`cart-note-without-${item.cartKey}`}
                            type="text"
                            value={item.noteWithout || ""}
                            onChange={(e) => {
                              const noteWithout = e.target.value;
                              const noteAdd = item.noteAdd || "";
                              updateCartItem(item.cartKey, {
                                noteWithout,
                                notes: buildModifiedRequestRemark(
                                  noteWithout,
                                  noteAdd,
                                ),
                              });
                            }}
                            onBlur={(e) => {
                              const noteWithout = String(
                                e.target.value || "",
                              ).trim();
                              const noteAdd = String(item.noteAdd || "").trim();
                              updateCartItem(item.cartKey, {
                                noteWithout,
                                noteAdd,
                                notes: buildModifiedRequestRemark(
                                  noteWithout,
                                  noteAdd,
                                ),
                              });
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            maxLength={80}
                            placeholder="Type Here"
                            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border)]/30 bg-white px-2.5 text-xs text-[var(--customer-ink)] placeholder:text-[var(--customer-muted)] focus:border-primary focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`cart-note-add-${item.cartKey}`}
                            className="w-14 shrink-0 text-[12px] font-bold text-[var(--customer-ink)]"
                          >
                            Add
                          </label>
                          <input
                            id={`cart-note-add-${item.cartKey}`}
                            type="text"
                            value={item.noteAdd || ""}
                            onChange={(e) => {
                              const noteAdd = e.target.value;
                              const noteWithout = item.noteWithout || "";
                              updateCartItem(item.cartKey, {
                                noteAdd,
                                notes: buildModifiedRequestRemark(
                                  noteWithout,
                                  noteAdd,
                                ),
                              });
                            }}
                            onBlur={(e) => {
                              const noteAdd = String(e.target.value || "").trim();
                              const noteWithout = String(
                                item.noteWithout || "",
                              ).trim();
                              updateCartItem(item.cartKey, {
                                noteWithout,
                                noteAdd,
                                notes: buildModifiedRequestRemark(
                                  noteWithout,
                                  noteAdd,
                                ),
                              });
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                            maxLength={80}
                            placeholder="Type Here"
                            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border)]/30 bg-white px-2.5 text-xs text-[var(--customer-ink)] placeholder:text-[var(--customer-muted)] focus:border-primary focus:outline-none"
                          />
                        </div>
                        <p className="text-[11px] text-[var(--customer-muted)]">
                          Optional — sent to the kitchen with this item
                        </p>
                      </div>
                    ) : null}
                  </div>
                );

                if (entry.type === "group") {
                  const groupItems = entry.items || [];
                  const mainItems = entry.mainItems || [];
                  const extraItems = entry.extraItems || [];
                  const groupTotal = groupItems.reduce(
                    (sum, it) => sum + getItemLineTotal(it),
                    0,
                  );
                  const groupChoiceTotal = groupItems.reduce(
                    (sum, it) => sum + getItemChoiceTotal(it),
                    0,
                  );
                  const totalGroupQty = groupItems.reduce(
                    (sum, it) => sum + (Number(it.quantity) || 0),
                    0,
                  );
                  const displayName =
                    entry.displayName || mainItems[0]?.name || "Item";
                  const displayCode =
                    entry.displayCode || mainItems[0]?.productCode || "";

                  return (
                    <div
                      key={entry.key}
                      className="rounded-xl border border-[var(--border)]/30 bg-white p-3.5 shadow-sm"
                    >
                      {/* Grouped card header */}
                      <div className="flex items-start justify-between gap-2 border-b border-[var(--border)]/20 pb-2">
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold leading-tight text-[var(--customer-ink)]">
                            {displayCode ? (
                              <span className="mr-1.5 text-[var(--customer-ink)]">
                                {displayCode}
                              </span>
                            ) : null}
                            {displayName}
                          </h4>
                        </div>
                        <div className="shrink-0 text-right">
                          <span className="text-sm font-bold tabular-nums text-[var(--customer-ink)]">
                            ${groupTotal.toFixed(2)}
                          </span>
                          {groupChoiceTotal > 0 ? (
                            <span className="block text-[10px] font-semibold tabular-nums text-orange-600">
                              incl. choices +${groupChoiceTotal.toFixed(2)}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Main variant lines */}
                      <div className="mt-2 space-y-2">
                        {mainItems.map((it) => {
                          const lineTotal = getItemLineTotal(it);
                          const sizeLabel =
                            it.selectedSize || it.size || "Standard";
                          const headerLabel = [
                            !/^standard$/i.test(sizeLabel)
                              ? `Size: ${sizeLabel}`
                              : "Standard",
                            it.preparationStyle || null,
                          ]
                            .filter(Boolean)
                            .join(" | ");

                          return (
                            <div
                              key={it.cartKey}
                              className="rounded-lg border border-[var(--border)]/20 bg-[var(--customer-surface-low)] px-2.5 py-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="min-w-0 text-xs font-semibold leading-snug text-[var(--customer-ink)]">
                                  {headerLabel}
                                  {Number(it.quantity) > 1 ? (
                                    <span className="ml-1.5 text-[11px] font-bold">
                                      ×{it.quantity}
                                    </span>
                                  ) : null}
                                </p>
                                <span className="shrink-0 text-xs font-bold tabular-nums text-[var(--customer-ink)]">
                                  ${lineTotal.toFixed(2)}
                                </span>
                              </div>

                              <LineSelectionChips item={it} includeHiddenDressing />

                              <div className="mt-2 flex items-center justify-between gap-2">
                                <div className="flex items-center rounded-lg bg-white shadow-sm">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateQuantity(it.cartKey, it.quantity - 1)
                                    }
                                    className="flex h-7 w-7 items-center justify-center text-[var(--customer-ink)] hover:text-primary"
                                    aria-label="Decrease"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span className="w-6 text-center text-xs font-bold tabular-nums">
                                    {it.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateQuantity(it.cartKey, it.quantity + 1)
                                    }
                                    className="flex h-7 w-7 items-center justify-center text-[var(--customer-ink)] hover:text-primary"
                                    aria-label="Increase"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeFromCart(it.cartKey)}
                                  className="p-1 text-[var(--customer-muted)] hover:text-red-600"
                                  aria-label={`Remove ${it.name}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {renderModifiedRequest(it)}
                            </div>
                          );
                        })}

                        {/* Grouped addons / extras inside the same card */}
                        {extraItems.length > 0 ? (
                          <div className="rounded-lg border border-dashed border-[var(--border)]/35 bg-[var(--customer-surface-low)]/60 px-2.5 py-2">
                            <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--customer-muted)]">
                              Addons
                            </p>
                            <div className="space-y-2">
                              {extraItems.map((ex) => {
                                const exTotal = getItemLineTotal(ex);
                                return (
                                  <div key={ex.cartKey} className="space-y-1">
                                    <div className="flex items-center justify-between gap-2 text-xs">
                                      <span className="min-w-0 font-semibold text-[var(--customer-ink)]">
                                        + {ex.name}
                                        {Number(ex.quantity) > 1
                                          ? ` ×${ex.quantity}`
                                          : ""}{" "}
                                        <span className="tabular-nums text-[var(--customer-muted)]">
                                          (+${exTotal.toFixed(2)})
                                        </span>
                                      </span>
                                      <div className="flex shrink-0 items-center gap-1.5">
                                        <div className="flex items-center rounded border bg-white">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateQuantity(
                                                ex.cartKey,
                                                ex.quantity - 1,
                                              )
                                            }
                                            className="flex h-6 w-6 items-center justify-center text-[var(--customer-ink)] hover:text-primary"
                                            aria-label={`Decrease ${ex.name}`}
                                          >
                                            <Minus className="h-3 w-3" />
                                          </button>
                                          <span className="w-5 text-center text-[11px] font-bold tabular-nums">
                                            {ex.quantity}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateQuantity(
                                                ex.cartKey,
                                                ex.quantity + 1,
                                              )
                                            }
                                            className="flex h-6 w-6 items-center justify-center text-[var(--customer-ink)] hover:text-primary"
                                            aria-label={`Increase ${ex.name}`}
                                          >
                                            <Plus className="h-3 w-3" />
                                          </button>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            removeFromCart(ex.cartKey)
                                          }
                                          className="text-[10px] font-bold text-[var(--customer-muted)] hover:text-red-600"
                                          aria-label={`Remove ${ex.name}`}
                                        >
                                          <Trash2 className="w-3 h-3"/>
                                        </button>
                                      </div>
                                    </div>
                                    <LineSelectionChips item={ex} includeHiddenDressing />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>

                      {/* Footer item count */}
                      <div className="mt-2 border-t border-[var(--border)]/20 pt-1.5 text-[11px] font-medium text-[var(--customer-muted)]">
                        {totalGroupQty} {totalGroupQty === 1 ? "item" : "items"}
                      </div>
                    </div>
                  );
                }

                const item = entry.item;
                return (
                  <div
                    key={item.cartKey}
                    className="flex flex-col gap-2 rounded-xl border border-[var(--border)]/20 bg-[var(--customer-surface-low)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-bold leading-snug text-[var(--customer-ink)]">
                          {item.productCode ? (
                            <span className="mr-1.5">{item.productCode}</span>
                          ) : null}
                          {item.name}
                        </h4>
                        {isOfferItem(item) ? (
                          (() => {
                            const offerLines = getOfferDetailLines(item);
                            if (!offerLines.length) return null;
                            return (
                              <div className="mt-1.5 space-y-1.5 text-xs text-[var(--customer-muted)]">
                                {offerLines.map((line) => (
                                  <div key={`${item.cartKey}-${line.label}`}>
                                    <p className="font-bold text-[var(--customer-ink)]">
                                      {line.label}
                                    </p>
                                    <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                                      {(line.values || [line.value]).map((value) => (
                                        <li
                                          key={`${item.cartKey}-${line.label}-${value}`}
                                        >
                                          {value}
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                ))}
                              </div>
                            );
                          })()
                        ) : (
                          <>
                            {item.size === "Extra" ||
                            item.selectedSize === "Extra" ? (
                              <p className="mt-1 text-xs font-medium text-[var(--customer-muted)]">
                                {item.parentProductName
                                  ? `Extra for ${item.parentProductName}`
                                  : "Extra"}
                              </p>
                            ) : (() => {
                              const sizeLabel = item.selectedSize || item.size;
                              const meta = [
                                sizeLabel && !/^standard$/i.test(sizeLabel)
                                  ? `Size: ${sizeLabel}`
                                  : null,
                                item.preparationStyle || null,
                              ]
                                .filter(Boolean)
                                .join(" | ");
                              return meta ? (
                                <p className="mt-1 text-xs font-semibold text-[var(--customer-ink)]">
                                  {meta}
                                </p>
                              ) : null;
                            })()}
                            <LineSelectionChips
                              item={item}
                              includeHiddenDressing
                            />
                          </>
                        )}
                        {isOfferItem(item) && cartIsOfferOnly ? (
                          <p className="mt-1.5 text-[11px] font-semibold text-[var(--customer-ink)]">
                            Book for a date at checkout (today–{offerMaxDate})
                          </p>
                        ) : null}
                        <span className="mt-1.5 inline-block">
                          <CartLinePrice item={item} />
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 pt-0.5">
                        <div className="flex items-center rounded-lg bg-white shadow-sm">
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(item.cartKey, item.quantity - 1)
                            }
                            className="flex h-8 w-8 items-center justify-center text-[var(--customer-ink)] hover:text-primary"
                            aria-label="Decrease"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateQuantity(item.cartKey, item.quantity + 1)
                            }
                            className="flex h-8 w-8 items-center justify-center text-[var(--customer-ink)] hover:text-primary"
                            aria-label="Increase"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.cartKey)}
                          className="p-1 text-[var(--customer-muted)] hover:text-red-600"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    {renderModifiedRequest(item)}
                  </div>
                );
              },
            )}
          </div>

          <div className="space-y-3 bg-[var(--customer-surface-low)] p-4">
            <div className="space-y-1 text-sm">
              <div className="flex justify-between text-[var(--customer-muted)]">
                <span>Subtotal</span>
                <span className="tabular-nums">${Number(totals.subTotal || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-[var(--customer-muted)]">
                <span>Tax</span>
                <span className="tabular-nums">
                  {quoting
                    ? "…"
                    : totals.taxTotal == null
                      ? "—"
                      : `$${Number(totals.taxTotal).toFixed(2)}`}
                </span>
              </div>
              <div className="flex justify-between pt-2 text-lg font-bold text-[var(--customer-ink)]">
                <span>Total</span>
                <span className="tabular-nums">
                  {totals.totalAmount == null
                    ? "—"
                    : `$${Number(totals.totalAmount).toFixed(2)}`}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={openCheckout}
              disabled={quoting || !quote}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-sm font-bold text-white shadow-lg transition-all hover:bg-primary-hover disabled:opacity-60"
            >
              Proceed to Checkout
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </>
      )}
    </>
  );

  const checkoutFlow = (
    <CheckoutFlowModal
      open={flowOpen}
      step={flowStep}
      onClose={() => {
        if (flowStep === 3) resetFlow();
        else setFlowOpen(false);
      }}
      onBackToDetails={() => setFlowStep(1)}
      onSubmitDetails={handleCheckoutSubmit}
      onConfirmOtp={handleConfirmOtp}
      onResendOtp={async () => {
        if (!pendingGuest) return;
        await handleCheckoutSubmit(pendingGuest);
      }}
      onOrderAgain={handleOrderAgain}
      submitting={sendingOtp}
      placing={placing}
      slots={todaySlots}
      todayISO={todayISO}
      cartIsOfferOnly={cartIsOfferOnly}
      offerMaxDate={offerMaxDate}
      todayHours={restaurant?.todayHours}
      hoursConfig={restaurant?.restaurantHours}
      cartItems={cartItems}
      totals={totals}
      quoting={quoting}
      brandName={brandName}
      address={address}
      email={pendingGuest?.email}
      guest={pendingGuest}
      order={placedOrder}
    />
  );

  if (isMenuMode) {
    return (
      <>
        <aside
          id="menu-order-bag"
          className="sticky top-24 hidden h-[calc(100vh-7rem)] w-[400px] shrink-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)]/40 bg-white shadow-sm lg:flex"
          aria-label="Your order bag"
        >
          {renderBagBody({ showClose: false })}
        </aside>

        {/* `contents` keeps this out of the menu flex row so products stay full-width on mobile */}
        <div className="contents lg:hidden">
          <div
            className={cn(
              "fixed inset-0 z-[60] bg-[var(--customer-ink)]/50 backdrop-blur-sm transition-opacity duration-300",
              open ? "opacity-100" : "pointer-events-none opacity-0"
            )}
            onClick={closeAll}
            aria-hidden={!open}
          />
          <aside
            className={cn(
              "fixed top-0 right-0 z-[60] flex h-full w-full max-w-lg flex-col bg-white shadow-2xl transition-transform duration-300 ease-in-out",
              open ? "translate-x-0" : "translate-x-full"
            )}
            aria-hidden={!open}
            aria-label="Your order bag"
          >
            {renderBagBody({ showClose: true })}
          </aside>
        </div>

        {checkoutFlow}
      </>
    );
  }

  return (
    <>
      <div
        className={cn(
          "fixed inset-0 z-[60] bg-[var(--customer-ink)]/50 backdrop-blur-sm transition-opacity duration-300",
          open ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        onClick={closeAll}
        aria-hidden={!open}
      />

      <aside
        className={cn(
          "fixed top-0 right-0 z-[60] flex h-full w-full max-w-lg flex-col bg-white shadow-2xl transition-transform duration-300 ease-in-out",
          open ? "translate-x-0" : "translate-x-full"
        )}
        aria-hidden={!open}
        aria-label="Your order bag"
      >
        {renderBagBody({ showClose: true })}
      </aside>

      {checkoutFlow}
    </>
  );
}

const FLOW_STEPS = [
  { id: 1, label: "Details" },
  { id: 2, label: "Verify" },
  { id: 3, label: "Confirmed" },
];

function CheckoutTimeline({ step }) {
  return (
    <ol className="flex w-full items-start justify-center px-4 pt-2 sm:px-8">
      {FLOW_STEPS.map((item, index) => {
        const done = step > item.id;
        const active = step === item.id;
        const isLast = index === FLOW_STEPS.length - 1;
        return (
          <li
            key={item.id}
            className="relative flex min-w-0 flex-1 flex-col items-center text-center"
          >
            {!isLast ? (
              <div
                className={cn(
                  "absolute left-[calc(50%+1rem)] right-[calc(-50%+1rem)] top-4 h-0.5 rounded-full transition-colors",
                  step > item.id
                    ? "bg-[var(--customer-ink)]"
                    : "bg-[var(--customer-surface-container)]"
                )}
                aria-hidden
              />
            ) : null}
            <span
              className={cn(
                "relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors",
                done && "bg-[var(--customer-ink)] text-white",
                active && "bg-primary text-white shadow-md",
                !done &&
                  !active &&
                  "bg-[var(--customer-surface-container)] text-[var(--customer-muted)]"
              )}
            >
              {done ? <Check className="h-4 w-4" /> : item.id}
            </span>
            <span
              className={cn(
                "mt-1.5 w-full px-1 text-[10px] font-semibold uppercase tracking-wide",
                active
                  ? "text-primary"
                  : done
                    ? "text-[var(--customer-ink)]"
                    : "text-[var(--customer-muted)]"
              )}
            >
              {item.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function CheckoutFlowModal({
  open,
  step,
  onClose,
  onBackToDetails,
  onSubmitDetails,
  onConfirmOtp,
  onResendOtp,
  onOrderAgain,
  submitting,
  placing,
  slots,
  todayISO,
  cartIsOfferOnly,
  offerMaxDate,
  todayHours,
  hoursConfig,
  cartItems,
  totals,
  quoting,
  brandName,
  address,
  email,
  guest,
  order,
}) {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
    reset,
  } = useForm({
    defaultValues: {
      fullName: "",
      countryCode: "+1",
      phone: "",
      email: "",
      offerFulfillmentDate: todayISO || "",
      pickupTime: "",
      message: "",
    },
  });

  const [digits, setDigits] = useState(["", "", "", ""]);
  const inputsRef = useRef([]);
  const [seconds, setSeconds] = useState(42);
  const watchedOfferDate = watch("offerFulfillmentDate");
  const watchedPickupTime = watch("pickupTime");

  const selectedDayHours = useMemo(() => {
    const dateStr = cartIsOfferOnly ? watchedOfferDate || todayISO : todayISO;
    if (!dateStr || dateStr === todayISO) {
      if (todayHours) return todayHours;
      if (hoursConfig) {
        return getTodayRestaurantHours(
          hoursConfig,
          dateProbeFromISO(todayISO),
          getRestaurantTimezone(),
        );
      }
      return null;
    }
    if (!hoursConfig) return todayHours;
    return getTodayRestaurantHours(
      hoursConfig,
      dateProbeFromISO(dateStr),
      getRestaurantTimezone(),
    );
  }, [cartIsOfferOnly, watchedOfferDate, todayISO, todayHours, hoursConfig]);

  const activeSlots = useMemo(() => {
    if (!cartIsOfferOnly) return slots || [];
    const dateStr = watchedOfferDate || todayISO;
    if (!dateStr || dateStr === todayISO) return slots || [];
    const dayHours = hoursConfig
      ? getTodayRestaurantHours(
          hoursConfig,
          dateProbeFromISO(dateStr),
          getRestaurantTimezone(),
        )
      : todayHours;
    return buildDaySlots(dayHours);
  }, [cartIsOfferOnly, watchedOfferDate, todayISO, slots, todayHours, hoursConfig]);

  // Keep pickup time valid when switching between today and a future offer date.
  useEffect(() => {
    if (!open || step !== 1) return;
    if (!watchedPickupTime) return;
    const stillValid = activeSlots.some((s) => s.value === watchedPickupTime);
    if (!stillValid) {
      setValue("pickupTime", "");
    }
  }, [open, step, activeSlots, watchedPickupTime, setValue]);

  useEffect(() => {
    if (!open) {
      reset({
        fullName: "",
        countryCode: "+1",
        phone: "",
        email: "",
        offerFulfillmentDate: todayISO || "",
        pickupTime: "",
        message: "",
      });
      setDigits(["", "", "", ""]);
      setSeconds(42);
      return;
    }
    if (step === 1 && guest) {
      reset({
        fullName: guest.fullName || "",
        countryCode: guest.countryCode || "+1",
        phone: guest.phone || "",
        email: guest.email || "",
        offerFulfillmentDate:
          guest.offerFulfillmentDate || todayISO || "",
        pickupTime: guest.pickupTime || "",
        message: guest.message || "",
      });
    }
  }, [open, step, guest, reset, todayISO]);

  useEffect(() => {
    if (!open || step !== 2) return undefined;
    setDigits(["", "", "", ""]);
    setSeconds(42);
    const t = setInterval(() => setSeconds((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [open, step]);

  if (!open) return null;

  const handleDigitChange = (value, index) => {
    const char = value.replace(/\D/g, "").slice(-1);
    const next = [...digits];
    next[index] = char;
    setDigits(next);
    if (char && index < 3) inputsRef.current[index + 1]?.focus();
  };

  const handleDigitKeyDown = (e, index) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
  };

  const pickup = order?.pickup || {};

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        aria-hidden
      />
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-[var(--customer-surface-low)] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-primary" />
            <div>
              <h2 className="text-lg font-bold text-[var(--customer-ink)]">
                {step === 3 ? "Order Confirmed" : "Complete Your Pickup"}
              </h2>
              <span className="text-[11px] text-[var(--customer-muted)]">
                {step === 1 &&
                  (cartIsOfferOnly &&
                  watchedOfferDate &&
                  watchedOfferDate !== todayISO
                    ? `Pay at ${brandName} · Offer pickup ${watchedOfferDate}`
                    : `Pay at ${brandName} · Same-day pickup`)}
                {step === 2 && "Check your inbox for the verification code"}
                {step === 3 && `Ticket #${order?.orderNumber || "—"}`}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={step === 3 ? onOrderAgain : onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--customer-surface-container)]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <CheckoutTimeline step={step} />

        <div className="min-h-0 flex-1 overflow-y-auto">
          <AnimatePresence mode="wait">
            {step === 1 ? (
              <motion.div
                key="step-details"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.22 }}
              >
            <form
              onSubmit={handleSubmit(async (data) => {
                await onSubmitDetails(data);
              })}
              className="grid grid-cols-1 gap-6 p-4 lg:grid-cols-12"
            >
              <div className="space-y-3 lg:col-span-7">
                {address ? (
                  <div className="space-y-1 rounded-xl border border-primary/50 bg-orange-50 p-4">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-primary">
                      <Store className="h-4 w-4" />
                      Pickup location
                    </div>
                    <p className="text-xs text-[var(--customer-muted)]">{address}</p>
                  </div>
                ) : null}

                <div className="space-y-3">
                  <span className="block text-xs font-bold uppercase text-[var(--customer-muted)]">
                    Contact Information
                  </span>
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold" htmlFor="co-name">
                        Full Name *
                      </label>
                      <input
                        id="co-name"
                        placeholder="Enter your full name"
                        className="w-full rounded-lg bg-[var(--customer-surface-low)] px-3.5 py-2.5 text-sm focus:bg-white focus:outline-none focus:shadow-[0_0_0_2px_var(--primary)]"
                        {...register("fullName", { required: "Name is required" })}
                      />
                      {errors.fullName ? (
                        <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>
                      ) : null}
                    </div>
                  </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold" htmlFor="co-phone">
                        Phone *
                      </label>
                      <div className="flex gap-2">
                        <select
                          placeholder="Select your country code"
                          className="w-1/3 rounded-lg bg-[var(--customer-surface-low)] px-3.5 py-2.5 text-sm focus:bg-white focus:outline-none focus:shadow-[0_0_0_2px_var(--primary)]"
                          {...register("countryCode", { required: "Required" })}
                        >
                          {countryCodes.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.code} ({c.country})
                            </option>
                          ))}
                        </select>
                        <input
                          id="co-phone"
                          type="tel"
                          placeholder="Enter your phone number"
                          className="w-2/3 rounded-lg bg-[var(--customer-surface-low)] px-3.5 py-2.5 text-sm focus:bg-white focus:outline-none focus:shadow-[0_0_0_2px_var(--primary)]"
                          {...register("phone", {
                            required: "Phone is required",
                            minLength: { value: 10, message: "Enter a valid phone" },
                          })}
                        />
                      </div>
                      {errors.phone ? (
                        <p className="mt-1 text-xs text-red-600">{errors.phone.message}</p>
                      ) : null}
                    </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold" htmlFor="co-email">
                      Email (for OTP &amp; receipt) *
                    </label>
                    <input
                      id="co-email"
                      type="email"
                      placeholder="Enter your email"
                      className="w-full rounded-lg bg-[var(--customer-surface-low)] px-3.5 py-2.5 text-sm focus:bg-white focus:outline-none focus:shadow-[0_0_0_2px_var(--primary)]"
                      {...register("email", {
                        required: "Email is required for verification",
                        pattern: {
                          value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                          message: "Enter a valid email",
                        },
                      })}
                    />
                    {errors.email ? (
                      <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
                    ) : null}
                    <p className="mt-1.5 text-[11px] text-[var(--customer-muted)]">
                      If your email is correct, we&apos;ll send a one-time code to verify it.
                    </p>
                  </div>
                </div>

                {cartIsOfferOnly ? (
                  <div className="space-y-2">
                    <label
                      htmlFor="co-offer-date"
                      className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--customer-muted)]"
                    >
                      <CalendarDays className="h-3.5 w-3.5 text-primary" aria-hidden />
                      Offer date
                    </label>
                    <input
                      id="co-offer-date"
                      type="date"
                      min={todayISO}
                      max={offerMaxDate || todayISO}
                      className="w-full rounded-lg bg-[var(--customer-surface-low)] px-3.5 py-2.5 text-sm focus:outline-none focus:shadow-[0_0_0_2px_var(--primary)]"
                      {...register("offerFulfillmentDate", {
                        required: "Offer date is required",
                      })}
                    />
                    <p className="text-[11px] text-[var(--customer-muted)]">
                      Offer valid through ({offerMaxDate || todayISO}) · {formatDateLabel(watchedOfferDate || todayISO)}
                    </p>
                    {errors.offerFulfillmentDate ? (
                      <p className="text-xs text-red-600">
                        {errors.offerFulfillmentDate.message}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-3">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--customer-muted)]">
                    <Clock className="h-3.5 w-3.5 text-primary" aria-hidden />
                    {cartIsOfferOnly &&
                    watchedOfferDate &&
                    watchedOfferDate !== todayISO
                      ? "Pickup time"
                      : "Pickup Time Today"}
                  </span>
                  {activeSlots.length === 0 ? (
                    <p className="rounded-lg border border-amber-100 bg-amber-50 px-3 py-3 text-sm text-amber-800">
                      {cartIsOfferOnly &&
                      watchedOfferDate &&
                      watchedOfferDate !== todayISO
                        ? selectedDayHours?.closed
                          ? "Restaurant is closed on this date. Please pick another day."
                          : "No pickup times available for this date."
                        : "Online pickup is closed for today. Please try again during restaurant hours."}
                    </p>
                  ) : (
                    <select
                      className="w-full rounded-lg bg-[var(--customer-surface-low)] px-3.5 py-2.5 text-sm focus:outline-none focus:shadow-[0_0_0_2px_var(--primary)]"
                      {...register("pickupTime", { required: "Pickup time is required" })}
                    >
                      <option value="">Select a time</option>
                      {activeSlots.map((slot) => (
                        <option key={slot.value} value={slot.value}>
                          {slot.label}
                        </option>
                      ))}
                    </select>
                  )}
                  {errors.pickupTime ? (
                    <p className="text-xs text-red-600">{errors.pickupTime.message}</p>
                  ) : null}
                  {selectedDayHours?.label && activeSlots.length > 0 ? (
                    <p className="text-[11px] text-[var(--customer-muted)]">
                      {cartIsOfferOnly &&
                      watchedOfferDate &&
                      watchedOfferDate !== todayISO
                        ? `${selectedDayHours.dayLabel || "Hours"} · ${selectedDayHours.label}`
                        : `Today · ${selectedDayHours.label}`}
                      {!selectedDayHours?.is24Hours
                        ? " (online orders: 30 min after open to 30 min before close)"
                        : ""}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold" htmlFor="co-note">
                    Special instructions (optional)
                  </label>
                  <textarea
                    id="co-note"
                    rows={2}
                    placeholder="Enter your special instructions (Optional)"
                    className="w-full rounded-lg bg-[var(--customer-surface-low)] px-3.5 py-2.5 text-sm focus:outline-none focus:shadow-[0_0_0_2px_var(--primary)]"
                    {...register("message")}
                  />
                </div>
              </div>

              <div className="flex min-h-0 flex-col rounded-2xl bg-[var(--customer-surface-low)] p-4 lg:col-span-5">
                <div className="flex shrink-0 items-center justify-between pb-3">
                  <h3 className="text-sm font-bold text-[var(--customer-ink)]">
                    Order Summary ({cartItems.length})
                  </h3>
                  <span className="text-[11px] font-semibold text-primary">
                    {cartIsOfferOnly && watchedOfferDate
                      ? `${watchedOfferDate} · Pickup`
                      : "Today · Pickup"}
                  </span>
                </div>
                <div className="min-h-0 flex-1 max-h-64 space-y-2.5 overflow-y-auto py-2 pr-1 text-sm lg:max-h-[380px]">
                    {groupOrderItemsForDisplay(cartItems, {
                      includeSeatInKey: false,
                    }).map((entry) => {
                      if (entry.type === "group") {
                        const mainItems = entry.mainItems || [];
                        const extraItems = entry.extraItems || [];
                        const groupTotal = (entry.items || []).reduce(
                          (sum, it) => sum + getItemLineTotal(it),
                          0,
                        );
                        return (
                          <div
                            key={entry.key}
                            className="space-y-1.5 rounded-lg border border-[var(--border)]/20 bg-white p-2.5 shadow-sm"
                          >
                            <div className="flex justify-between gap-2">
                              <span className="font-bold text-[var(--customer-ink)]">
                                {entry.displayCode
                                  ? `${entry.displayCode} `
                                  : ""}
                                {entry.displayName}
                              </span>
                              <span className="shrink-0 font-bold tabular-nums text-primary">
                                ${groupTotal.toFixed(2)}
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {mainItems.map((item) => {
                                const notes = String(item.notes || "").trim();
                                const sizeLabel =
                                  item.selectedSize || item.size || "Standard";
                                return (
                                  <div
                                    key={item.cartKey}
                                    className="space-y-0.5 pl-2 text-xs"
                                  >
                                    <div className="flex justify-between gap-2 font-semibold text-[var(--customer-ink)]">
                                      <span>
                                        {!/^standard$/i.test(sizeLabel)
                                          ? `Size: ${sizeLabel}`
                                          : "Standard"}
                                        {item.preparationStyle
                                          ? ` | ${item.preparationStyle}`
                                          : ""}
                                        {Number(item.quantity) > 1
                                          ? ` × ${item.quantity}`
                                          : ""}
                                      </span>
                                      <span className="tabular-nums">
                                        ${getItemLineTotal(item).toFixed(2)}
                                      </span>
                                    </div>
                                    <LineSelectionChips
                                      item={item}
                                      includeHiddenDressing
                                    />
                                    {notes ? (
                                      <div className="text-xs font-medium italic text-amber-800">
                                        Remark: {notes}
                                      </div>
                                    ) : null}
                                  </div>
                                );
                              })}
                              {extraItems.length > 0 ? (
                                <div className="border-t border-dashed border-[var(--border)]/30 pt-1 pl-2">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--customer-muted)]">
                                    Addons
                                  </p>
                                  {extraItems.map((ex) => (
                                    <div
                                      key={ex.cartKey}
                                      className="flex justify-between gap-2 text-xs text-[var(--customer-ink)]"
                                    >
                                      <span>
                                        + {ex.name}
                                        {Number(ex.quantity) > 1
                                          ? ` ×${ex.quantity}`
                                          : ""}
                                      </span>
                                      <span className="tabular-nums text-[var(--customer-muted)]">
                                        +${getItemLineTotal(ex).toFixed(2)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        );
                      }

                      const item = entry.item;
                      const notes = String(item.notes || "").trim();
                      const sizeLabel =
                        item.selectedSize || item.size || "Standard";
                      return (
                        <div
                          key={item.cartKey}
                          className="space-y-1.5 rounded-lg border border-[var(--border)]/20 bg-white p-2.5 shadow-sm"
                        >
                          <div className="flex justify-between gap-2">
                            <span className="min-w-0 font-bold text-[var(--customer-ink)]">
                              {item.productCode ? `${item.productCode} ` : ""}
                              {item.name}
                            </span>
                            <span className="shrink-0 text-right">
                              <CartLinePrice item={item} />
                            </span>
                          </div>
                          {isOfferItem(item) ? (
                            (() => {
                              const offerLines = getOfferDetailLines(item);
                              if (!offerLines.length && !notes) return null;
                              return (
                                <div className="space-y-1.5 pl-2 text-xs">
                                  {offerLines.map((line) => (
                                    <div
                                      key={`${item.cartKey}-sum-${line.label}`}
                                    >
                                      <p className="font-bold text-[var(--customer-ink)]">
                                        {line.label}
                                      </p>
                                      <ul className="list-disc space-y-0.5 pl-4 text-[var(--customer-muted)]">
                                        {(line.values || [line.value]).map(
                                          (value) => (
                                            <li
                                              key={`${item.cartKey}-sum-${line.label}-${value}`}
                                            >
                                              {value}
                                            </li>
                                          ),
                                        )}
                                      </ul>
                                    </div>
                                  ))}
                                  {notes ? (
                                    <div className="font-medium italic text-amber-800">
                                      Remark: {notes}
                                    </div>
                                  ) : null}
                                </div>
                              );
                            })()
                          ) : (
                            <div className="space-y-0.5 pl-2 text-xs">
                              <div className="font-semibold text-[var(--customer-ink)]">
                                {item.size === "Extra" ||
                                item.selectedSize === "Extra"
                                  ? item.parentProductName
                                    ? `Extra for ${item.parentProductName}`
                                    : "Extra"
                                  : !/^standard$/i.test(sizeLabel)
                                    ? `Size: ${sizeLabel}`
                                    : "Standard"}
                                {item.preparationStyle
                                  ? ` | ${item.preparationStyle}`
                                  : ""}
                                {Number(item.quantity) > 1
                                  ? ` × ${item.quantity}`
                                  : ""}
                              </div>
                              <LineSelectionChips
                                item={item}
                                includeHiddenDressing
                              />
                              {notes ? (
                                <div className="font-medium italic text-amber-800">
                                  Remark: {notes}
                                </div>
                              ) : null}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>

                <div className="mt-auto shrink-0 space-y-3 pt-2">
                  <div className="space-y-1.5 border-t border-[var(--border)]/30 pt-3 text-sm">
                    <div className="flex justify-between text-[var(--customer-muted)]">
                      <span>Subtotal</span>
                      <span className="tabular-nums">
                        ${Number(totals.subTotal || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--customer-muted)]">
                      <span>Tax</span>
                      <span className="tabular-nums">
                        {quoting || totals.taxTotal == null
                          ? "—"
                          : `$${Number(totals.taxTotal).toFixed(2)}`}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 text-lg font-bold text-[var(--customer-ink)]">
                      <span>Total Due</span>
                      <span className="tabular-nums text-primary">
                        {totals.totalAmount == null
                          ? "—"
                          : `$${Number(totals.totalAmount).toFixed(2)}`}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="submit"
                      disabled={
                        submitting ||
                        activeSlots.length === 0 ||
                        quoting ||
                        !totals.totalAmount
                      }
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-sm font-bold text-white shadow-lg hover:bg-primary-hover disabled:opacity-60"
                    >
                      <Mail className="h-5 w-5" />
                      {submitting ? "Sending code…" : "Send OTP & Continue"}
                    </button>
                    <p className="text-center text-[11px] text-[var(--customer-muted)]">
                      Next: verify your email, then we send the order to the kitchen.
                    </p>
                  </div>
                </div>
              </div>
            </form>
              </motion.div>
            ) : null}

            {step === 2 ? (
              <motion.div
                key="step-otp"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.22 }}
                className="mx-auto flex max-w-md flex-col items-center px-6 py-8 text-center"
              >
              <div className="mb-4 rounded-2xl border border-primary/20 bg-orange-50 px-4 py-3 text-sm text-[var(--customer-ink)]">
                <p className="font-semibold text-primary">OTP sent</p>
                <p className="mt-0.5 text-[var(--customer-muted)]">
                  If <span className="font-semibold text-[var(--customer-ink)]">{email}</span> is
                  correct, you&apos;ll receive a 4-digit code shortly.
                </p>
              </div>

              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-orange-100 text-primary">
                <Mail className="h-7 w-7" />
              </div>
              <h3 className="text-2xl font-semibold text-[var(--customer-ink)]">Verify Your Email</h3>
              <p className="mt-1 mb-5 text-sm text-[var(--customer-muted)]">
                Enter the code to confirm your order
              </p>

              <div className="mb-4 flex items-center justify-center gap-3">
                {digits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      inputsRef.current[i] = el;
                    }}
                    value={d}
                    onChange={(e) => handleDigitChange(e.target.value, i)}
                    onKeyDown={(e) => handleDigitKeyDown(e, i)}
                    inputMode="numeric"
                    maxLength={1}
                    className="h-14 w-12 rounded-xl bg-[var(--customer-surface-low)] text-center text-2xl font-bold focus:bg-white focus:outline-none focus:shadow-[0_0_0_2px_var(--primary)]"
                    autoFocus={i === 0}
                  />
                ))}
              </div>

              <div className="mb-4 flex items-center gap-1 text-sm text-[var(--customer-muted)]">
                {seconds > 0 ? (
                  <>
                    <span>Resend code in</span>
                    <span className="font-bold text-primary">
                      0:{String(seconds).padStart(2, "0")}
                    </span>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onResendOtp}
                    className="font-semibold text-primary hover:underline"
                  >
                    Resend code
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={placing || digits.join("").length < 4}
                onClick={() => onConfirmOtp(digits.join(""))}
                className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-white shadow-md hover:bg-primary-hover disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {placing ? "Placing order…" : "Confirm & Send to Kitchen"}
              </button>
              <button
                type="button"
                onClick={onBackToDetails}
                className="text-sm text-[var(--customer-muted)] hover:text-[var(--customer-ink)]"
              >
                Edit email or contact info
              </button>
              </motion.div>
            ) : null}

            {step === 3 && order ? (
              <motion.div
                key="step-confirm"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.28 }}
                className="flex flex-col items-center px-6 py-8 text-center"
              >
              <div className="relative mb-5 flex h-24 w-24 items-center justify-center">
                <motion.span
                  className="absolute inset-0 rounded-full bg-primary/20"
                  initial={{ scale: 0.6, opacity: 0.8 }}
                  animate={{ scale: 1.35, opacity: 0 }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                />
                <motion.div
                  className="relative flex h-20 w-20 items-center justify-center rounded-full bg-primary text-white shadow-lg"
                  initial={{ scale: 0.35, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 260, damping: 16 }}
                >
                  <motion.span
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: 0.15, type: "spring", stiffness: 320, damping: 14 }}
                  >
                    <Check className="h-10 w-10" strokeWidth={3} />
                  </motion.span>
                </motion.div>
              </div>

              <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
                Ticket #{order.orderNumber}
              </span>
              <h3 className="mt-1 text-2xl font-bold text-[var(--customer-ink)] sm:text-3xl">
                Order Confirmed!
              </h3>
              <p className="mt-2 max-w-md text-sm text-[var(--customer-muted)]">
                Thank you! The kitchen at {brandName} has received your order. Pay when you pick up.
              </p>

              <div className="mt-6 w-full max-w-lg space-y-4 rounded-xl bg-[var(--customer-surface-low)] p-4 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[var(--customer-ink)]">Pickup</span>
                  <span className="flex items-center gap-1 text-[11px] font-bold text-primary">
                    <Clock className="h-3.5 w-3.5" />
                    {pickup.label || pickup.time || "Same day"}
                  </span>
                </div>
                {address ? (
                  <div className="flex items-start gap-3 text-sm">
                    <Store className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                    <div>
                      <div className="font-bold text-[var(--customer-ink)]">{brandName}</div>
                      <div className="text-[var(--customer-muted)]">{address}</div>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="mt-6 flex w-full max-w-lg flex-col gap-3 sm:flex-row">
                <a
                  href={`/order/${encodeURIComponent(order.orderNumber)}?phone=${encodeURIComponent(
                    String(order.contactNumber || "").replace(/\D/g, "")
                  )}`}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--customer-surface-container)] px-4 py-3 text-sm font-semibold text-[var(--customer-ink)] transition-colors hover:bg-[var(--customer-surface-low)]"
                >
                  Track Order
                </a>
                <button
                  type="button"
                  onClick={onOrderAgain}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-primary-hover"
                >
                  Order Again
                </button>
              </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
