"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  Loader2,
  CreditCard,
  Banknote,
  Gift,
  Percent,
  Tag,
  X,
  User,
  Check,
  CheckCircle2,
  DollarSign,
  Plus,
  Trash2,
  Users,
  ArrowLeft,
  Merge,
  Split,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useKeyboardAwareInputs } from "@/hooks/useKeyboardAwareInputs";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { buildStaffDiscountState } from "@/lib/orders/staffDiscount";
import {
  computeOrderServiceCharge,
  formatServiceTaxRate,
  isActiveServiceTax,
  SERVICE_CHARGE_NO_TIP_MESSAGE,
} from "@/lib/orders/serviceCharge";
import {
  buildSeatSplitRows,
  computeItemSplitGroupTotals,
  groupItemsBySeat,
  filterItemsBySeats,
  filterItemsBySeat,
  filterItemsBySplitRefs,
  formatSeatLabel,
  formatMergedSeatLabel,
  proportionalOrderTotalsForItems,
  getSeatRemainingDue,
  getOrderPaidAmount,
  getUnsettledSeatNumbers,
  isSeatSettled,
  normalizeSeatNumber,
  seatKey,
} from "@/lib/orders/seatHelpers";
import ItemSplitPicker, {
  getUnassignedItemUnitsCount,
} from "@/components/sales/ItemSplitPicker";
import CustomerReceipt from "@/components/receipts/CustomerReceipt";
import SalesNavMenuButton from "@/components/employee/SalesNavMenuButton";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const CARD_TYPES = [
  { name: "Visa", image: "/card/visa.png" },
  { name: "Mastercard", image: "/card/mastercard.webp" },
  { name: "Debit", image: "/card/Debit.webp" },
];

function formatDiscountOption(coupon) {
  const amount =
    coupon.discountType === "percent"
      ? `${coupon.value}%`
      : `$${Number(coupon.value).toFixed(2)}`;
  return `${coupon.code} — ${amount}`;
}

function emptySplitRow(overrides = {}) {
  return {
    id: `split-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    amount: "",
    method: "Card",
    cardType: "",
    seatNumber: null,
    seatNumbers: null,
    itemRefs: [],
    cashAmount: 0,
    cardAmount: 0,
    tipAmount: 0,
    tipMethod: null,
    paymentMethod: "Card",
    lockedCashAmount: 0,
    lockedCardAmount: 0,
    lockedCards: [],
    cardAmountTendered: "",
    amountTendered: "",
    giftUseAmount: 0,
    mergedFrom: undefined,
    ...overrides,
  };
}

/** Sync cash/card/tip/method on a split row from locked + tendered + paymentMethod. */
function syncRowTenders(row) {
  const dueRaw = round2(parseFloat(row.amount) || 0);
  const giftUse = round2(
    Math.min(Math.max(0, Number(row.giftUseAmount) || 0), dueRaw),
  );
  const due = round2(Math.max(0, dueRaw - giftUse));
  const rowLockedCards = Array.isArray(row.lockedCards)
    ? row.lockedCards.filter((c) => (Number(c?.amount) || 0) > 0)
    : [];
  const lockedCardFromArr = round2(
    rowLockedCards.reduce((s, c) => s + (Number(c.amount) || 0), 0),
  );
  const lockedCard =
    rowLockedCards.length > 0
      ? lockedCardFromArr
      : round2(Math.max(0, Number(row.lockedCardAmount) || 0));
  const lockedCash = round2(Math.max(0, Number(row.lockedCashAmount) || 0));
  const pm = row.paymentMethod || "Card";

  const effectiveCardDue = round2(
    Math.max(0, due - lockedCash - (rowLockedCards.length > 0 ? lockedCard : 0)),
  );
  const effectiveCashDue = round2(Math.max(0, due - lockedCard));

  const parsedCard =
    row.cardAmountTendered === "" || row.cardAmountTendered == null
      ? NaN
      : parseFloat(row.cardAmountTendered);
  const parsedCash =
    row.amountTendered === "" || row.amountTendered == null
      ? NaN
      : parseFloat(row.amountTendered);

  const cardPay = Number.isFinite(parsedCard)
    ? Math.max(0, parsedCard)
    : effectiveCardDue;
  const cashPay = Number.isFinite(parsedCash)
    ? Math.max(0, parsedCash)
    : effectiveCashDue;

  const cashSplitAmount =
    (pm === "Card" || pm === "GiftCard") &&
    effectiveCardDue > 0 &&
    Number.isFinite(parsedCard) &&
    cardPay < effectiveCardDue
      ? round2(effectiveCardDue - Math.min(cardPay, effectiveCardDue))
      : 0;

  const cardSplitFromCash =
    pm === "Cash" &&
    effectiveCashDue > 0 &&
    Number.isFinite(parsedCash) &&
    cashPay < effectiveCashDue
      ? round2(effectiveCashDue - Math.min(cashPay, effectiveCashDue))
      : 0;

  const giftSplitRemaining =
    pm === "GiftCard" && due > 0.009 && !Number.isFinite(parsedCard) && !Number.isFinite(parsedCash)
      ? due
      : 0;

  const cardOverpay =
    pm === "Card" &&
    Number.isFinite(parsedCard) &&
    cardPay > effectiveCardDue
      ? round2(cardPay - effectiveCardDue)
      : 0;
  const cashOverpay =
    pm === "Cash" &&
    Number.isFinite(parsedCash) &&
    cashPay > effectiveCashDue &&
    cardSplitFromCash === 0
      ? round2(cashPay - effectiveCashDue)
      : 0;

  const tip = round2(cardOverpay || cashOverpay || 0);
  const tipMethod =
    cashOverpay > 0 ? "Cash" : cardOverpay > 0 ? "Card" : null;

  let cashAmount = lockedCash;
  let cardAmount = lockedCard;
  const cardTenderEntered = Number.isFinite(parsedCard);
  const cashTenderEntered = Number.isFinite(parsedCash);

  if (pm === "Card") {
    // Empty input does not count as paid — staff must type Exact or an amount.
    if (cardTenderEntered) {
      const applied = round2(Math.min(cardPay, effectiveCardDue));
      cardAmount = round2(lockedCard + applied);
      if (cashSplitAmount > 0) {
        // Partial card — remainder not yet assigned
      } else if (tip > 0) {
        cardAmount = round2(cardAmount + tip);
      }
    }
  } else if (pm === "Cash") {
    if (cashTenderEntered) {
      const applied = round2(Math.min(cashPay, effectiveCashDue));
      cashAmount = round2(lockedCash + applied);
      if (cardSplitFromCash > 0) {
        // Partial cash — remainder not yet assigned
      } else if (tip > 0) {
        cashAmount = round2(cashAmount + tip);
      }
    }
  } else if (pm === "GiftCard") {
    // Gift covers giftUse; any locked card/cash already counted; tenders optional for remainder
    if (Number.isFinite(parsedCard) && cardPay > 0) {
      cardAmount = round2(
        lockedCard + round2(Math.min(cardPay, effectiveCardDue)),
      );
    }
    if (Number.isFinite(parsedCash) && cashPay > 0) {
      cashAmount = round2(
        lockedCash + round2(Math.min(cashPay, effectiveCashDue)),
      );
    }
  }

  const parts = [];
  if (giftUse > 0) parts.push("Gift Card");
  if (cashAmount > 0) parts.push("Cash");
  if (cardAmount > 0) parts.push("Card");
  const method =
    parts.length === 0
      ? pm === "GiftCard"
        ? "Gift Card"
        : "Card"
      : parts.length === 1
        ? parts[0]
        : parts.join(" + ");

  return {
    ...row,
    cashAmount,
    cardAmount,
    giftAmount: giftUse,
    tipAmount: tip,
    tipMethod: tip > 0 ? tipMethod : null,
    method,
    _cashSplitAmount: cashSplitAmount,
    _cardSplitFromCash: cardSplitFromCash,
    _giftSplitRemaining: giftSplitRemaining,
  };
}

function isRowReady(row) {
  const synced = syncRowTenders(row);
  const nameOk = String(synced.name || "").trim().length > 0;
  const amt = parseFloat(synced.amount);
  const amtOk = Number.isFinite(amt) && amt > 0;
  if (!nameOk || !amtOk) return false;

  const pm = row.paymentMethod || "Card";
  const dueRaw = round2(parseFloat(row.amount) || 0);
  const giftUse = round2(
    Math.min(Math.max(0, Number(row.giftUseAmount) || 0), dueRaw),
  );
  const due = round2(Math.max(0, dueRaw - giftUse));
  const rowLockedCards = Array.isArray(row.lockedCards)
    ? row.lockedCards.filter((c) => (Number(c?.amount) || 0) > 0)
    : [];
  const lockedCard =
    rowLockedCards.length > 0
      ? round2(
          rowLockedCards.reduce((s, c) => s + (Number(c.amount) || 0), 0),
        )
      : round2(Math.max(0, Number(row.lockedCardAmount) || 0));
  const lockedCash = round2(Math.max(0, Number(row.lockedCashAmount) || 0));
  const remainingToEnter = round2(
    Math.max(0, due - lockedCard - lockedCash),
  );
  const cardEntered =
    row.cardAmountTendered !== "" &&
    row.cardAmountTendered != null &&
    Number.isFinite(parseFloat(row.cardAmountTendered));
  const cashEntered =
    row.amountTendered !== "" &&
    row.amountTendered != null &&
    Number.isFinite(parseFloat(row.amountTendered));

  // Require an explicit amount in the active tender input before Ready / Complete.
  if (remainingToEnter > 0.009) {
    if (pm === "Card" && !cardEntered) return false;
    if (pm === "Cash" && !cashEntered) return false;
    if (pm === "GiftCard" && !cardEntered && !cashEntered && giftUse < dueRaw - 0.009) {
      return false;
    }
  }

  if (
    synced._cashSplitAmount > 0 ||
    synced._cardSplitFromCash > 0 ||
    synced._giftSplitRemaining > 0.009
  ) {
    return false;
  }
  const giftPart = round2(Number(synced.giftAmount) || 0);
  const tenderSum = round2(
    (Number(synced.cashAmount) || 0) +
      (Number(synced.cardAmount) || 0) +
      giftPart,
  );
  const expected = round2(amt + (Number(synced.tipAmount) || 0));
  if (Math.abs(tenderSum - expected) > 0.01) return false;
  if ((Number(synced.cardAmount) || 0) > 0 && !String(synced.cardType || "").trim()) {
    return false;
  }
  return true;
}

function buildDefaultCustomSplitRows(count = 2) {
  const n = Math.max(2, Math.floor(Number(count) || 2));
  return Array.from({ length: n }, (_, i) =>
    emptySplitRow({
      id: `split-${i + 1}`,
      name: i < 26 ? `Seat ${String.fromCharCode(65 + i)}` : `Seat ${i + 1}`,
    }),
  );
}

function buildDefaultItemSplitRows(count = 2, seatNumbers = []) {
  const uniqueSeats = Array.isArray(seatNumbers)
    ? [...new Set(seatNumbers.filter((n) => n != null && n >= 1))].sort(
        (a, b) => a - b,
      )
    : [];
  if (uniqueSeats.length >= 2) {
    return uniqueSeats.map((seatNum, i) =>
      emptySplitRow({
        id: `item-bill-${i + 1}`,
        name: `Seat ${seatNum}`,
        itemRefs: [],
      }),
    );
  }
  const n = Math.max(2, Math.floor(Number(count) || 2));
  return Array.from({ length: n }, (_, i) =>
    emptySplitRow({
      id: `item-bill-${i + 1}`,
      name: `Bill ${i + 1}`,
      itemRefs: [],
    }),
  );
}

function isSplitRowActive(row, splitMode) {
  const amt = round2(parseFloat(row?.amount) || 0);
  if (!(amt > 0)) return false;
  if (splitMode === "by_items") {
    return Array.isArray(row?.itemRefs) && row.itemRefs.length > 0;
  }
  return true;
}

function seatsLabelForRow(row) {
  if (!row || typeof row !== "object") return null;
  if (Array.isArray(row.seatNumbers) && row.seatNumbers.length) {
    return formatMergedSeatLabel(row.seatNumbers);
  }
  if (row.seatNumber !== undefined && row.seatNumber !== null) {
    return formatSeatLabel(row.seatNumber);
  }
  return null;
}

export default function OrderPaymentView({
  order,
  sessionId,
  guestName: guestNameProp,
  onGuestNameChange,
  serviceTax,
  applyServiceCharge = false,
  onPaid,
  onCancel,
  backLabel = "Back",
  seatMode = null,
  initialTab = null,
  restaurantDetails = null,
}) {
  useKeyboardAwareInputs();
  const isSeatPayMode =
    seatMode !== null && seatMode !== undefined && seatMode !== "";
  const seatPayNumber =
    seatMode === "table" || seatMode === "TABLE"
      ? null
      : normalizeSeatNumber(seatMode);
  const isRemainingPayMode =
    !isSeatPayMode &&
    String(order?.paymentStatus || "").toUpperCase() === "PARTIAL";
  const unsettledSeatNumbers = isRemainingPayMode
    ? getUnsettledSeatNumbers(order)
    : [];

  const orderSeatNumbers = useMemo(() => {
    const nums = (order?.items || [])
      .map((it) => normalizeSeatNumber(it?.seatNumber ?? it?.seat))
      .filter((n) => n != null && n >= 1);
    return [...new Set(nums)].sort((a, b) => a - b);
  }, [order?.items]);

  const activeSplitSeatNumbers = useMemo(() => {
    if (isRemainingPayMode && unsettledSeatNumbers.length >= 2) {
      return unsettledSeatNumbers.filter((n) => n != null && n >= 1);
    }
    return orderSeatNumbers;
  }, [isRemainingPayMode, unsettledSeatNumbers, orderSeatNumbers]);

  const defaultSplitSeatCount = useMemo(() => {
    if (activeSplitSeatNumbers.length >= 2) {
      return activeSplitSeatNumbers.length;
    }
    return 2;
  }, [activeSplitSeatNumbers]);

  const resolvedInitialBillMode =
    !isSeatPayMode && initialTab === "by_seat" ? "by_seat" : "full";
  const [paymentMethod, setPaymentMethod] = useState("Card");
  const [billMode, setBillMode] = useState(resolvedInitialBillMode); // full | by_seat | split
  const [splitMode, setSplitMode] = useState("custom"); // custom | by_items
  const [selectedSeatKey, setSelectedSeatKey] = useState(null);
  const [bySeatRow, setBySeatRow] = useState(() =>
    emptySplitRow({ id: "by-seat-active", name: "Seat 1" }),
  );
  const [paymentSplits, setPaymentSplits] = useState(() =>
    buildDefaultCustomSplitRows(defaultSplitSeatCount),
  );
  const [selectedSplitId, setSelectedSplitId] = useState(null);
  const [mergeSelectedIds, setMergeSelectedIds] = useState([]);
  /** Which remaining-seat receipt accordion is open (seat key). */
  const [openReceiptSeatKey, setOpenReceiptSeatKey] = useState(null);
  const [includeServiceCharge, setIncludeServiceCharge] = useState(false);
  const [internalGuestName, setInternalGuestName] = useState("");
  const [discountCode, setDiscountCode] = useState("");
  const [availableDiscounts, setAvailableDiscounts] = useState([]);
  const [appliedDiscount, setAppliedDiscount] = useState(null);
  const [giftCardCode, setGiftCardCode] = useState("");
  const [giftCardBalance, setGiftCardBalance] = useState(null);
  const [giftCardDetails, setGiftCardDetails] = useState(null);
  const [isGiftCardModalOpen, setIsGiftCardModalOpen] = useState(false);
  const [isVerifyingGiftCard, setIsVerifyingGiftCard] = useState(false);
  const [giftCardError, setGiftCardError] = useState("");
  const [giftCardUseAmount, setGiftCardUseAmount] = useState(0);
  const [selectedCardType, setSelectedCardType] = useState("");
  const [cardAmountTendered, setCardAmountTendered] = useState("");
  const [amountTendered, setAmountTendered] = useState("");
  const [lockedCardAmount, setLockedCardAmount] = useState(0);
  const [lockedCards, setLockedCards] = useState([]);
  const [lockedCashAmount, setLockedCashAmount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [staffDiscountEmployee, setStaffDiscountEmployee] = useState(null);
  const [staffDiscountLoading, setStaffDiscountLoading] = useState(false);

  const isStaffOrder = order?.source === "STAFF";

  const isGuestControlled = guestNameProp !== undefined;
  const guestName = isGuestControlled ? guestNameProp : internalGuestName;
  const setGuestName = (value) => {
    if (isGuestControlled) {
      onGuestNameChange?.(value);
    } else {
      setInternalGuestName(value);
    }
  };

  const rawSession = sessionId ?? order?.tableSession;
  const resolvedSessionId =
    rawSession && typeof rawSession === "object"
      ? rawSession._id || rawSession.id || null
      : rawSession || null;

  const subtotal = Number(order?.subTotal || 0);
  const rawBaseTax =
    Array.isArray(order?.items) && order.items.length > 0
      ? order.items.reduce(
          (s, it) => s + Number(it.tax || 0) * Number(it.qty || 1),
          0,
        )
      : Number(order?.taxTotal || 0);
  const discountAmount = appliedDiscount
    ? appliedDiscount.type === "%"
      ? (subtotal * appliedDiscount.value) / 100
      : Math.min(Number(appliedDiscount.value) || 0, subtotal)
    : Number(order?.discountTotal || 0);
  const taxableRatio =
    subtotal > 0 ? Math.max(0, subtotal - discountAmount) / subtotal : 1;
  const totalTax = round2(rawBaseTax * taxableRatio);

  const canOfferServiceCharge = isActiveServiceTax(serviceTax);
  const computedServiceCharge = canOfferServiceCharge
    ? computeOrderServiceCharge({
        serviceTax,
        subtotal,
        discountAmount,
      })
    : 0;
  const serviceChargeTotal = includeServiceCharge ? computedServiceCharge : 0;
  const serviceChargeName = includeServiceCharge
    ? serviceTax?.name || order?.serviceChargeName || "Server Charge"
    : null;
  const orderBillWithoutSc = Math.max(
    0,
    round2(subtotal - discountAmount + totalTax),
  );
  const orderBillWithSc = Math.max(
    0,
    round2(orderBillWithoutSc + computedServiceCharge),
  );
  const orderBillTotal = includeServiceCharge
    ? orderBillWithSc
    : orderBillWithoutSc;

  /** Seat share of service charge (what this payment actually adds). */
  const seatServiceChargeShare = (() => {
    if (!isSeatPayMode || !(computedServiceCharge > 0)) return 0;
    const base = {
      items: order?.items || [],
      taxTotal: totalTax,
      discountTotal: discountAmount,
      giftcardUsedAmount: 0,
      paymentSplits: order?.paymentSplits || [],
    };
    const without = getSeatRemainingDue(
      { ...base, totalAmount: orderBillWithoutSc, serviceChargeTotal: 0 },
      seatPayNumber,
    );
    const withSc = getSeatRemainingDue(
      {
        ...base,
        totalAmount: orderBillWithSc,
        serviceChargeTotal: computedServiceCharge,
      },
      seatPayNumber,
    );
    return round2(
      Math.max(0, (withSc?.due || 0) - (without?.due || 0)),
    );
  })();
  const displayServiceCharge = isSeatPayMode
    ? seatServiceChargeShare
    : computedServiceCharge;

  const seatRemainingInfo = isSeatPayMode
    ? getSeatRemainingDue(
        {
          items: order?.items || [],
          totalAmount: orderBillTotal,
          taxTotal: totalTax,
          serviceChargeTotal,
          discountTotal: discountAmount,
          giftcardUsedAmount: 0,
          paymentSplits: order?.paymentSplits || [],
        },
        seatPayNumber,
      )
    : null;
  const priorPaidAmount = useMemo(
    () => getOrderPaidAmount(order?.paymentSplits),
    [order?.paymentSplits],
  );
  const hasPriorPayments =
    isRemainingPayMode || priorPaidAmount > 0.009;
  /** Payable amount for current UI (full bill, remaining seats, or one seat). */
  const total = isSeatPayMode
    ? Math.max(0, round2(seatRemainingInfo?.due || 0))
    : hasPriorPayments
      ? Math.max(0, round2(orderBillTotal - priorPaidAmount))
      : orderBillTotal;
  const seatPayLabel = isSeatPayMode
    ? seatRemainingInfo?.name || formatSeatLabel(seatPayNumber)
    : isRemainingPayMode
      ? unsettledSeatNumbers.length
        ? `Remaining · ${unsettledSeatNumbers
            .map((s) => formatSeatLabel(s))
            .join(", ")}`
        : "Remaining seats"
      : null;

  const remainingSeatDueRows = isRemainingPayMode
    ? unsettledSeatNumbers.map((seatNum) => {
        const info = getSeatRemainingDue(
          {
            items: order?.items || [],
            totalAmount: orderBillTotal,
            taxTotal: totalTax,
            serviceChargeTotal,
            discountTotal: discountAmount,
            giftcardUsedAmount: 0,
            paymentSplits: order?.paymentSplits || [],
          },
          seatNum,
        );
        return {
          seatNumber: seatNum,
          key: seatKey(seatNum),
          label: info?.name || formatSeatLabel(seatNum),
          due: Math.max(0, round2(info?.due || 0)),
        };
      })
    : [];

  const modalDiscountPct =
    appliedDiscount?.type === "%"
      ? Number(appliedDiscount.value)
      : subtotal > 0 && discountAmount > 0
        ? Math.round((discountAmount / subtotal) * 1000) / 10
        : null;

  const modalDiscountLabel =
    modalDiscountPct != null && modalDiscountPct > 0
      ? `Discount (${modalDiscountPct}%)`
      : discountAmount > 0
        ? `Discount ($${discountAmount.toFixed(2)})`
        : "Discount";

  const modalHstRate = (() => {
    const breakdownRatesSum = (order?.taxBreakdown || []).reduce(
      (sum, t) => sum + (Number(t.rate) || 0),
      0,
    );
    if (breakdownRatesSum > 0) return Math.round(breakdownRatesSum * 10) / 10;
    const taxableBase = Math.max(0, subtotal - discountAmount);
    if (taxableBase > 0 && totalTax > 0) {
      return Math.round((totalTax / taxableBase) * 1000) / 10;
    }
    return null;
  })();
  const modalHstLabel =
    modalHstRate != null && modalHstRate > 0 ? `HST (${modalHstRate}%)` : "HST";

  const lockedCardsTotal = round2(
    lockedCards.reduce((s, c) => s + (Number(c?.amount) || 0), 0),
  );
  const lockedCard =
    lockedCards.length > 0
      ? lockedCardsTotal
      : round2(Math.max(0, lockedCardAmount));
  const lockedCash = round2(Math.max(0, lockedCashAmount));
  const afterLocks = round2(Math.max(0, total - lockedCard - lockedCash));

  const giftCardEnteredClamped =
    giftCardBalance !== null
      ? round2(
          Math.min(
            Math.max(0, Number(giftCardUseAmount) || 0),
            giftCardBalance,
          ),
        )
      : 0;
  const giftCardUsedPreview =
    giftCardBalance !== null
      ? Math.min(giftCardEnteredClamped, afterLocks)
      : 0;
  const giftCardTipPreview =
    giftCardBalance !== null && !includeServiceCharge
      ? round2(Math.max(0, giftCardEnteredClamped - afterLocks))
      : 0;
  const remainingAfterGift =
    giftCardBalance !== null
      ? round2(Math.max(0, afterLocks - giftCardUsedPreview))
      : afterLocks;

  const giftUsed = giftCardBalance !== null ? giftCardUsedPreview : 0;

  // By-seat splits apply gift per group (Card/Cash/Gift Card on each seat).
  // Custom splits still support an order-level gift that reduces the pool first.
  const splitDue = round2(
    Math.max(0, total - (splitMode === "by_seat" ? 0 : giftUsed)),
  );
  const seatBucketCount = isRemainingPayMode
    ? unsettledSeatNumbers.length
    : groupItemsBySeat(order?.items || []).length;
  const canSplitBySeat = seatBucketCount >= 2;
  const splitAllocated = round2(
    paymentSplits.reduce(
      (sum, row) => sum + (parseFloat(row.amount) || 0),
      0,
    ),
  );
  const splitRemaining = round2(splitDue - splitAllocated);
  const giftCoversSplitBill =
    billMode === "split" &&
    splitMode !== "by_seat" &&
    giftUsed > 0 &&
    splitDue < 0.01;

  // Keep by_items split amounts synced if discount, service charge, tax, or gift card changes.
  useEffect(() => {
    if (billMode !== "split" || splitMode !== "by_items") return;
    setPaymentSplits((prev) => {
      const groupTotals = computeItemSplitGroupTotals(
        totalsBaseOrder,
        prev,
        splitDue,
      );
      let changed = false;
      const next = prev.map((row, idx) => {
        const gt = groupTotals[idx];
        const amtStr = round2(gt?.totalAmount || 0).toFixed(2);
        if (row.amount === amtStr) return row;
        changed = true;
        return {
          ...row,
          amount: amtStr,
          cardAmountTendered: "",
          amountTendered: "",
        };
      });
      return changed ? next : prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billMode, splitMode, splitDue, discountAmount, totalTax, serviceChargeTotal]);

  const syncedSplits = useMemo(
    () => paymentSplits.map((row) => syncRowTenders(row)),
    [paymentSplits],
  );

  const activeSyncedSplits = useMemo(
    () => syncedSplits.filter((row) => isSplitRowActive(row, splitMode)),
    [syncedSplits, splitMode],
  );

  const itemSplitUnassignedCount = useMemo(
    () =>
      billMode === "split" && splitMode === "by_items"
        ? getUnassignedItemUnitsCount(order?.items || [], paymentSplits)
        : 0,
    [billMode, splitMode, order?.items, paymentSplits],
  );

  const splitsValid =
    billMode === "split" &&
    (giftCoversSplitBill ||
      (activeSyncedSplits.length >= 1 &&
        (splitMode !== "by_items" || itemSplitUnassignedCount === 0) &&
        Math.abs(splitRemaining) < 0.01 &&
        activeSyncedSplits.every((row) => isRowReady(row))));

  const applySeatSplitRows = (dueAmount) => {
    let items = order?.items || [];
    if (isRemainingPayMode && unsettledSeatNumbers.length) {
      const allowed = new Set(unsettledSeatNumbers.map((n) => seatKey(n)));
      items = items.filter((it) =>
        allowed.has(seatKey(normalizeSeatNumber(it?.seatNumber ?? it?.seat))),
      );
    }
    const rows = buildSeatSplitRows({
      items,
      totalAmount: dueAmount,
      taxTotal: totalTax,
      serviceChargeTotal,
      discountTotal: discountAmount,
      giftcardUsedAmount: splitMode === "by_seat" ? 0 : giftUsed,
    });
    if (rows.length < 2) return false;
    const mapped = rows.map((row, i) =>
      emptySplitRow({
        id: `seat-split-${row.seatNumber ?? "table"}-${i}`,
        name: row.name,
        amount: Number(row.amount || 0).toFixed(2),
        method: "Card",
        cardType: "",
        seatNumber: row.seatNumber,
        seatNumbers: [row.seatNumber],
        paymentMethod: "Card",
      }),
    );
    setPaymentSplits(mapped);
    setSelectedSplitId(mapped[0]?.id || null);
    setMergeSelectedIds([]);
    setOpenReceiptSeatKey(seatKey(mapped[0]?.seatNumber));
    return true;
  };

  const effectiveCardDue = round2(
    Math.max(0, total - giftUsed - lockedCash - (lockedCards.length > 0 ? lockedCard : 0)),
  );
  const parsedCardAmount =
    cardAmountTendered === "" ? NaN : parseFloat(cardAmountTendered);
  const cardPayAmount = Number.isFinite(parsedCardAmount)
    ? Math.max(0, parsedCardAmount)
    : effectiveCardDue;

  const effectiveCashDue = round2(Math.max(0, total - giftUsed - lockedCard));
  const parsedCashAmount =
    amountTendered === "" ? NaN : parseFloat(amountTendered);
  const cashPayAmount = Number.isFinite(parsedCashAmount)
    ? Math.max(0, parsedCashAmount)
    : effectiveCashDue;

  const cashSplitAmount =
    paymentMethod === "Card" &&
    effectiveCardDue > 0 &&
    cardPayAmount < effectiveCardDue
      ? round2(effectiveCardDue - Math.min(cardPayAmount, effectiveCardDue))
      : 0;

  const cardSplitFromCash =
    paymentMethod === "Cash" &&
    effectiveCashDue > 0 &&
    Number.isFinite(parsedCashAmount) &&
    cashPayAmount < effectiveCashDue
      ? round2(effectiveCashDue - Math.min(cashPayAmount, effectiveCashDue))
      : 0;

  const cardOverpay =
    paymentMethod === "Card" &&
    Number.isFinite(parsedCardAmount) &&
    cardPayAmount > effectiveCardDue
      ? round2(cardPayAmount - effectiveCardDue)
      : 0;
  const cashOverpay =
    paymentMethod === "Cash" &&
    Number.isFinite(parsedCashAmount) &&
    cashPayAmount > effectiveCashDue &&
    cardSplitFromCash === 0
      ? round2(cashPayAmount - effectiveCashDue)
      : 0;
  const autoTip = round2(cardOverpay || cashOverpay || 0);
  const tipMethod =
    cashOverpay > 0 ? "Cash" : cardOverpay > 0 ? "Card" : null;

  const unsettledSeatsKey = unsettledSeatNumbers.map((n) => seatKey(n)).join(",");

  // Default open receipt to first remaining seat.
  useEffect(() => {
    if (!isRemainingPayMode || !unsettledSeatsKey) return;
    const keys = unsettledSeatsKey.split(",");
    setOpenReceiptSeatKey((prev) => {
      if (prev != null && keys.includes(String(prev))) return prev;
      return keys[0] || null;
    });
  }, [isRemainingPayMode, unsettledSeatsKey]);

  // When service charge is toggled, Exact tenders must follow the new due —
  // otherwise the old Exact amount looks like a tip or remaining due.
  const prevIncludeScRef = useRef(includeServiceCharge);
  useEffect(() => {
    if (prevIncludeScRef.current === includeServiceCharge) return;
    prevIncludeScRef.current = includeServiceCharge;
    if (billMode === "split" && !isSeatPayMode) return;
    setLockedCardAmount(0);
    setLockedCards([]);
    setLockedCashAmount(0);
    if (paymentMethod === "Card") {
      setCardAmountTendered(effectiveCardDue.toFixed(2));
      setAmountTendered("");
    } else if (paymentMethod === "Cash") {
      setAmountTendered(effectiveCashDue.toFixed(2));
      setCardAmountTendered("");
    } else if (giftCardBalance !== null) {
      setGiftCardUseAmount(
        round2(Math.min(giftCardBalance, Math.max(0, total))),
      );
      setCardAmountTendered("");
      setAmountTendered("");
    } else {
      setCardAmountTendered("");
      setAmountTendered("");
    }
  }, [
    includeServiceCharge,
    billMode,
    isSeatPayMode,
    paymentMethod,
    effectiveCardDue,
    effectiveCashDue,
    giftCardBalance,
    total,
  ]);

  const selectPaymentMethod = (method) => {
    setLockedCardAmount(0);
    setLockedCards([]);
    setLockedCashAmount(0);
    setPaymentMethod(method);
  };

  const switchForRemainder = (
    method,
    { lockCard, lockCardType, lockCash } = {},
  ) => {
    if (method === "Card2" && lockCard != null) {
      const amt = round2(Math.max(0, lockCard));
      if (amt > 0) {
        setLockedCards((prev) => [
          ...prev,
          { cardType: String(lockCardType || "").trim() || "Card", amount: amt },
        ]);
      }
    } else if (lockCard != null) {
      setLockedCardAmount(round2(Math.max(0, lockCard)));
    }
    if (lockCash != null) {
      setLockedCashAmount(round2(Math.max(0, lockCash)));
    }
    setPaymentMethod(method === "Card2" ? "Card" : method);
  };

  const addSplitRow = () => {
    const row = emptySplitRow({
      id: `split-${Date.now()}-${paymentSplits.length + 1}`,
      name: `Seat ${String.fromCharCode(65 + paymentSplits.length)}`,
    });
    setPaymentSplits((prev) => [...prev, row]);
    setSelectedSplitId(row.id);
  };

  const removeSplitRow = (id) => {
    setPaymentSplits((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((row) => row.id !== id);
    });
    setMergeSelectedIds((prev) => prev.filter((x) => x !== id));
    if (selectedSplitId === id) setSelectedSplitId(null);
  };

  const updateSplitRow = (id, patch) => {
    setPaymentSplits((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  };

  const selectSplitPaymentMethod = (id, method) => {
    updateSplitRow(id, {
      paymentMethod: method,
      lockedCardAmount: 0,
      lockedCashAmount: 0,
      cardAmountTendered: "",
      amountTendered: "",
      method:
        method === "Cash"
          ? "Cash"
          : method === "GiftCard"
            ? "Gift Card"
            : "Card",
      cardType: method === "Cash" || method === "GiftCard" ? "" : undefined,
      ...(method !== "GiftCard" ? { giftUseAmount: 0 } : {}),
    });
  };

  const switchSplitForRemainder = (
    id,
    method,
    { lockCard, lockCash, lockGift } = {},
  ) => {
    const patch = {
      paymentMethod: method,
      method:
        method === "Cash"
          ? "Cash"
          : method === "GiftCard"
            ? "Gift Card"
            : "Card",
    };
    if (lockCard != null) patch.lockedCardAmount = round2(Math.max(0, lockCard));
    if (lockCash != null) patch.lockedCashAmount = round2(Math.max(0, lockCash));
    if (lockGift != null) patch.giftUseAmount = round2(Math.max(0, lockGift));
    if (method === "Card") {
      patch.cardAmountTendered = "";
    }
    if (method === "Cash") {
      patch.amountTendered = "";
    }
    if (method === "GiftCard") {
      patch.cardAmountTendered = "";
      patch.amountTendered = "";
    }
    updateSplitRow(id, patch);
  };

  const splitEqually = (count) => {
    const n = Math.max(1, Math.min(12, Number(count) || 2));
    const each = Math.floor((splitDue * 100) / n) / 100;
    const last = round2(splitDue - each * (n - 1));
    const next = Array.from({ length: n }, (_, i) =>
      emptySplitRow({
        id: `split-${Date.now()}-${i}`,
        name: paymentSplits[i]?.name || `Seat ${String.fromCharCode(65 + i)}`,
        amount: (i === n - 1 ? last : each).toFixed(2),
        method: paymentSplits[i]?.method || "Card",
        cardType: paymentSplits[i]?.cardType || "",
        paymentMethod: paymentSplits[i]?.paymentMethod || "Card",
      }),
    );
    setPaymentSplits(next);
    setSelectedSplitId(next[0]?.id || null);
    setMergeSelectedIds([]);
  };

  const fillRemainingOnLast = () => {
    if (paymentSplits.length === 0) return;
    const lastId = paymentSplits[paymentSplits.length - 1].id;
    const others = paymentSplits
      .slice(0, -1)
      .reduce((sum, row) => sum + (parseFloat(row.amount) || 0), 0);
    const fill = round2(Math.max(0, splitDue - others));
    updateSplitRow(lastId, { amount: fill.toFixed(2) });
  };

  const toggleMergeSelect = (id) => {
    setMergeSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const mergeSelectedGroups = () => {
    const selected = paymentSplits.filter((r) =>
      mergeSelectedIds.includes(r.id),
    );
    if (selected.length < 2) {
      toast.error("Select at least two payment groups to merge.");
      return;
    }
    const seatSet = [];
    const seen = new Set();
    for (const row of selected) {
      const seats =
        Array.isArray(row.seatNumbers) && row.seatNumbers.length
          ? row.seatNumbers
          : row.seatNumber !== undefined
            ? [row.seatNumber]
            : [];
      for (const s of seats) {
        const key = s == null ? "table" : String(s);
        if (seen.has(key)) continue;
        seen.add(key);
        seatSet.push(s == null ? null : s);
      }
    }
    const amount = round2(
      selected.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0),
    );
    const merged = emptySplitRow({
      id: `merged-${Date.now()}`,
      name: formatMergedSeatLabel(seatSet),
      amount: amount.toFixed(2),
      seatNumber: seatSet.find((n) => n != null) ?? null,
      seatNumbers: seatSet,
      paymentMethod: "Card",
      method: "Card",
      mergedFrom: selected.map((r) => ({ ...r })),
    });
    const selectedSet = new Set(mergeSelectedIds);
    const remaining = paymentSplits.filter((r) => !selectedSet.has(r.id));
    setPaymentSplits([...remaining, merged]);
    setSelectedSplitId(merged.id);
    setMergeSelectedIds([]);
    const firstSeat = seatSet.find((n) => n != null);
    if (firstSeat !== undefined) {
      setOpenReceiptSeatKey(seatKey(firstSeat));
    }
    toast.success(`Merged ${formatMergedSeatLabel(seatSet)}`);
  };

  const unmergeSelectedGroup = () => {
    const row = paymentSplits.find((r) => r.id === selectedSplitId);
    if (!row) return;
    if (Array.isArray(row.mergedFrom) && row.mergedFrom.length) {
      const rest = paymentSplits.filter((r) => r.id !== row.id);
      setPaymentSplits([...rest, ...row.mergedFrom.map((r) => ({ ...r }))]);
      setSelectedSplitId(row.mergedFrom[0]?.id || null);
      setMergeSelectedIds([]);
      return;
    }
    if (Array.isArray(row.seatNumbers) && row.seatNumbers.length > 1) {
      toast.error("Recalc seats to rebuild individual seat groups.");
      return;
    }
    toast.error("This group cannot be unmerged.");
  };

  const selectedSplit =
    paymentSplits.find((r) => r.id === selectedSplitId) || null;
  const selectedSynced = selectedSplit
    ? syncRowTenders(selectedSplit)
    : null;

  useEffect(() => {
    if (isStaffOrder) return;
    const loadDiscounts = async () => {
      try {
        const res = await fetch("/api/orders/discount");
        const json = await res.json();
        if (json.success) setAvailableDiscounts(json.data || []);
      } catch {
        setAvailableDiscounts([]);
      }
    };
    loadDiscounts();
  }, [isStaffOrder, order?._id]);

  useEffect(() => {
    if (!order) return;

    setPaymentMethod("Card");
    setBillMode(!isSeatPayMode && initialTab === "by_seat" ? "by_seat" : "full");
    setSplitMode("custom");
    setSelectedSeatKey(null);
    setBySeatRow(emptySplitRow({ id: "by-seat-active", name: "Seat 1" }));
    setPaymentSplits(buildDefaultCustomSplitRows(defaultSplitSeatCount));
    setSelectedSplitId(null);
    setMergeSelectedIds([]);
    setDiscountCode("");
    setGiftCardCode("");
    setGiftCardBalance(null);
    setGiftCardDetails(null);
    setIsGiftCardModalOpen(false);
    setGiftCardError("");
    setGiftCardUseAmount(0);
    setSelectedCardType("");
    setCardAmountTendered("");
    setAmountTendered("");
    setLockedCardAmount(0);
    setLockedCards([]);
    setLockedCashAmount(0);
    setIsSubmitting(false);
    setStaffDiscountEmployee(null);
    setStaffDiscountLoading(false);
    setIncludeServiceCharge(
      Boolean(applyServiceCharge) ||
        Number(order.serviceChargeTotal || 0) > 0,
    );

    if (!isGuestControlled) {
      setInternalGuestName(order.partyName || order.guestName || "");
    }

    if (order.source === "STAFF") {
      const staffId = String(order.staffFor?._id || order.staffFor || "");
      setAppliedDiscount(
        Number(order.discountTotal || 0) > 0
          ? {
              code: "STAFF",
              value: Number(order.discountTotal),
              type: "$",
            }
          : null,
      );
      setStaffDiscountLoading(true);
      const applyStaffDiscount = async () => {
        try {
          const res = await fetch("/api/sales/employees");
          const json = await res.json();
          const employees = json.success ? json.data || [] : [];
          const emp = employees.find(
            (e) => String(e.id || e._id) === staffId,
          );
          setStaffDiscountEmployee(emp || null);
          setAppliedDiscount(
            buildStaffDiscountState(emp?.staffDiscount, emp?.name),
          );
        } catch {
          setStaffDiscountEmployee(null);
        } finally {
          setStaffDiscountLoading(false);
        }
      };
      applyStaffDiscount();
      return;
    }

    setAppliedDiscount(
      order.discountCode && Number(order.discountTotal || 0) > 0
        ? {
            code: order.discountCode,
            value: Number(order.discountTotal),
            type: "$",
          }
        : null,
    );
  }, [order?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const priorPaidSplits = Array.isArray(order?.paymentSplits)
    ? order.paymentSplits
    : [];

  const bySeatGroups = useMemo(() => {
    const rawGroups = groupItemsBySeat(order?.items || []);
    const baseForSeats = {
      items: order?.items || [],
      totalAmount: orderBillTotal,
      taxTotal: totalTax,
      serviceChargeTotal,
      discountTotal: discountAmount,
      giftcardUsedAmount: 0,
      paymentSplits: Array.isArray(order?.paymentSplits)
        ? order.paymentSplits
        : [],
    };
    return rawGroups.map((g) => {
      const info = getSeatRemainingDue(baseForSeats, g.seatNumber);
      const due = round2(Math.max(0, info?.due || 0));
      const share = round2(Math.max(0, info?.share || 0));
      const paid = isSeatSettled(
        baseForSeats.paymentSplits,
        g.seatNumber,
        baseForSeats,
      );
      return {
        seatNumber: g.seatNumber,
        key: seatKey(g.seatNumber),
        label: formatSeatLabel(g.seatNumber),
        displayTitle:
          g.seatNumber == null
            ? "Table"
            : `Seat ${String(g.seatNumber).padStart(2, "0")}`,
        items: g.items,
        due,
        share,
        paid,
      };
    });
  }, [
    order?.items,
    order?.paymentSplits,
    orderBillTotal,
    totalTax,
    serviceChargeTotal,
    discountAmount,
  ]);

  const bySeatGroupsKey = bySeatGroups
    .map((g) => `${g.key}:${g.paid ? "1" : "0"}:${g.due.toFixed(2)}`)
    .join("|");

  // Auto-select the first unpaid seat when entering By Seat mode
  useEffect(() => {
    if (isSeatPayMode || billMode !== "by_seat") return;
    if (!bySeatGroups.length) {
      setSelectedSeatKey(null);
      return;
    }
    const current = bySeatGroups.find((g) => g.key === selectedSeatKey);
    if (current && !current.paid) return;
    const firstUnpaid = bySeatGroups.find((g) => !g.paid) || null;
    if (firstUnpaid) {
      setSelectedSeatKey(firstUnpaid.key);
      setBySeatRow(
        emptySplitRow({
          id: `by-seat-${firstUnpaid.key}`,
          name: firstUnpaid.label,
          amount: firstUnpaid.due.toFixed(2),
          seatNumber: firstUnpaid.seatNumber,
          seatNumbers: [firstUnpaid.seatNumber],
        }),
      );
    } else {
      setSelectedSeatKey(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billMode, isSeatPayMode, bySeatGroupsKey]);

  const selectedBySeatGroup =
    bySeatGroups.find((g) => g.key === selectedSeatKey) || null;

  const selectBySeatGroup = (group) => {
    if (!group || group.paid) return;
    setSelectedSeatKey(group.key);
    setOpenReceiptSeatKey(group.key);
    setBySeatRow(
      emptySplitRow({
        id: `by-seat-${group.key}`,
        name: group.label,
        amount: group.due.toFixed(2),
        seatNumber: group.seatNumber,
        seatNumbers: [group.seatNumber],
      }),
    );
  };

  const bySeatEffectiveRow = selectedBySeatGroup
    ? {
        ...bySeatRow,
        name: String(bySeatRow.name || "").trim() || selectedBySeatGroup.label,
        amount: selectedBySeatGroup.due.toFixed(2),
        seatNumber: selectedBySeatGroup.seatNumber,
        seatNumbers: [selectedBySeatGroup.seatNumber],
      }
    : bySeatRow;

  const bySeatSyncedRow = syncRowTenders(bySeatEffectiveRow);

  if (!order) return null;

  const updateGiftCardUseAmount = (raw) => {
    if (giftCardBalance === null) return;
    if (raw === "" || raw === null || raw === undefined) {
      setGiftCardUseAmount(0);
      return;
    }
    const n = parseFloat(raw);
    if (!Number.isFinite(n)) return;
    // Allow extra over bill for tip only when service charge is not applied
    const maxUse = includeServiceCharge
      ? Math.min(giftCardBalance, afterLocks)
      : giftCardBalance;
    setGiftCardUseAmount(round2(Math.min(Math.max(0, n), maxUse)));
  };

  const handleApplyDiscount = async () => {
    if (!discountCode.trim()) {
      toast.error("Enter a discount code.");
      return;
    }
    try {
      const res = await fetch("/api/orders/discount", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: discountCode }),
      });
      const json = await res.json();
      if (json.success) {
        setAppliedDiscount({
          code: json.data.code,
          value: json.data.value,
          type: json.data.discountType === "percent" ? "%" : "$",
        });
        toast.success("Discount applied!");
      } else {
        toast.error(json.message || "Invalid discount code");
        setAppliedDiscount(null);
      }
    } catch {
      toast.error("Failed to apply discount");
    }
  };

  const handleRemoveDiscount = () => {
    setAppliedDiscount(null);
    setDiscountCode("");
  };

  const verifyGiftCard = async (overrideCode) => {
    const raw =
      typeof overrideCode === "string" ? overrideCode : giftCardCode;
    if (!raw || !raw.trim()) return;
    const normalizedCode = raw.trim().toUpperCase();
    setGiftCardCode(normalizedCode);
    setIsVerifyingGiftCard(true);
    setGiftCardError("");
    setGiftCardBalance(null);
    setGiftCardDetails(null);
    try {
      const res = await fetch(
        `/api/menu/giftcards?code=${encodeURIComponent(normalizedCode)}`,
      );
      const json = await res.json();
      if (json.success) {
        const actualBalance = Number(
          json.data?.balance ?? json.data?.value ?? 0,
        );
        if (actualBalance <= 0) {
          const exhausted = "Gift card balance is exhausted";
          setGiftCardError(exhausted);
          toast.error(exhausted);
          return;
        }
        setGiftCardDetails(json.data);
        setIsGiftCardModalOpen(true);
      } else {
        const message =
          json.message || "Only issued active gift cards can be used";
        setGiftCardError(message);
        toast.error(message);
      }
    } catch {
      setGiftCardError("Failed to verify Gift Card");
    } finally {
      setIsVerifyingGiftCard(false);
    }
  };

  const handleApplyGiftCard = () => {
    const actualBalance = Number(
      giftCardDetails.balance ?? giftCardDetails.value ?? 0,
    );
    const useAmt = round2(Math.min(actualBalance, total));
    setGiftCardBalance(actualBalance);
    setGiftCardUseAmount(useAmt);
    if (useAmt >= total) {
      setAmountTendered("");
      setCardAmountTendered("");
    }
    setIsGiftCardModalOpen(false);
  };

  const handleRemoveGiftCard = () => {
    setGiftCardBalance(null);
    setGiftCardDetails(null);
    setGiftCardCode("");
    setGiftCardError("");
    setGiftCardUseAmount(0);
    setIsGiftCardModalOpen(false);
  };

  const handlePayment = async () => {
    try {
      if (isSeatPayMode) {
        if (total < 0.01) {
          toast.error("No remaining balance for this seat.");
          return;
        }
        if (isSeatSettled(order?.paymentSplits, seatPayNumber, order)) {
          toast.error(`${seatPayLabel || "This seat"} has already been paid.`);
          return;
        }
      }

      if (!isSeatPayMode && billMode === "by_seat") {
        if (!selectedBySeatGroup) {
          toast.error("Select an unpaid seat to pay.");
          return;
        }
        if (selectedBySeatGroup.paid || selectedBySeatGroup.due < 0.01) {
          toast.error(`${selectedBySeatGroup.label} has already been paid.`);
          return;
        }
        const liveSeatRow = syncRowTenders({
          ...bySeatRow,
          name:
            String(bySeatRow.name || "").trim() || selectedBySeatGroup.label,
          amount: selectedBySeatGroup.due.toFixed(2),
          seatNumber: selectedBySeatGroup.seatNumber,
          seatNumbers: [selectedBySeatGroup.seatNumber],
        });
        if (!isRowReady(liveSeatRow)) {
          toast.error(
            `Complete the payment method and amount for ${selectedBySeatGroup.label}.`,
          );
          return;
        }
        if (includeServiceCharge && (Number(liveSeatRow.tipAmount) || 0) > 0) {
          toast.error(SERVICE_CHARGE_NO_TIP_MESSAGE);
          return;
        }

        setIsSubmitting(true);
        const seatGiftUsed = round2(Number(liveSeatRow.giftAmount) || 0);
        const seatCashAmt = round2(Number(liveSeatRow.cashAmount) || 0);
        const seatCardAmt = round2(Number(liveSeatRow.cardAmount) || 0);
        const seatTip = round2(Number(liveSeatRow.tipAmount) || 0);
        const seatTipMethod = seatTip > 0 ? liveSeatRow.tipMethod : null;
        const seatParty =
          String(liveSeatRow.name || "").trim() ||
          String(guestName || "").trim() ||
          selectedBySeatGroup.label;
        const seatLockedCards = Array.isArray(bySeatRow.lockedCards)
          ? bySeatRow.lockedCards.filter((c) => (Number(c?.amount) || 0) > 0)
          : [];
        const seatLockedSum = round2(
          seatLockedCards.reduce((s, c) => s + (Number(c.amount) || 0), 0),
        );
        const seatCurrentCard = round2(Math.max(0, seatCardAmt - seatLockedSum));
        const seatFinalCardType = String(liveSeatRow.cardType || "").trim();
        const seatCardTypes = [
          ...seatLockedCards.map((c) => String(c.cardType || "").trim()).filter(Boolean),
          ...(seatCurrentCard > 0 && seatFinalCardType ? [seatFinalCardType] : []),
        ];
        const uniqueSeatCardTypes = [...new Set(seatCardTypes)];
        const seatCardType =
          seatCardAmt > 0
            ? uniqueSeatCardTypes.join(" + ") || null
            : null;
        const seatMethodLabel = (() => {
          if (seatLockedCards.length === 0) {
            return seatCardAmt > 0 && seatCardType && liveSeatRow.method === "Card"
              ? `Card - ${seatCardType}`
              : liveSeatRow.method;
          }
          const parts = [];
          if (seatGiftUsed > 0) parts.push("Gift Card");
          if (seatCashAmt > 0) parts.push("Cash");
          if (uniqueSeatCardTypes.length > 0) {
            parts.push(...uniqueSeatCardTypes.map((t) => `Card - ${t}`));
          } else if (seatCardAmt > 0) {
            parts.push("Card");
          }
          return parts.join(" + ") || liveSeatRow.method;
        })();

        const seatCardBreakdown =
          seatLockedCards.length > 0
            ? [
                ...seatLockedCards.map((c) => ({
                  cardType: String(c.cardType || "Card").trim() || "Card",
                  amount: round2(Number(c.amount) || 0),
                })),
                ...(seatCurrentCard > 0
                  ? [
                      {
                        cardType: seatFinalCardType || "Card",
                        amount: seatCurrentCard,
                      },
                    ]
                  : []),
              ]
            : [];

        const seatPayload = {
          orderId: order._id,
          amount: selectedBySeatGroup.due,
          method: seatMethodLabel,
          ...(seatCardBreakdown.length >= 2
            ? { cardBreakdown: seatCardBreakdown }
            : {}),
          sessionId: resolvedSessionId || undefined,
          seatPayment: true,
          seatNumber:
            selectedBySeatGroup.seatNumber == null
              ? "table"
              : selectedBySeatGroup.seatNumber,
          tipAmount: seatTip,
          tipMethod: seatTipMethod,
          discountTotal: discountAmount,
          discountCode: appliedDiscount ? appliedDiscount.code : null,
          discountPercent:
            appliedDiscount?.type === "%"
              ? Number(appliedDiscount.value)
              : subtotal > 0 && discountAmount > 0
                ? Math.round((discountAmount / subtotal) * 1000) / 10
                : null,
          guestName: seatParty,
          partyName: seatParty,
          guestCount: order.guestCount ?? null,
          cashAmount: seatCashAmt,
          cardAmount: seatCardAmt,
          applyServiceCharge: Boolean(includeServiceCharge),
          serviceChargeTotal: includeServiceCharge ? serviceChargeTotal : 0,
          serviceChargeName: includeServiceCharge ? serviceChargeName : null,
          ...(seatCardType ? { cardType: seatCardType } : {}),
          ...(seatGiftUsed > 0 && giftCardCode
            ? {
                giftCardCode: giftCardCode.trim().toUpperCase(),
                giftCardUsedAmount: seatGiftUsed,
                splitAmount: round2(
                  Math.max(0, selectedBySeatGroup.due - seatGiftUsed),
                ),
              }
            : {}),
        };

        const res = await fetch("/api/sales/payments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(seatPayload),
        });
        const json = await res.json();
        if (json.success) {
          const paidOrder = json.data || {};
          const settled =
            String(paidOrder.paymentStatus || "").toUpperCase() === "PAID";
          toast.success(
            settled
              ? `Final payment (${selectedBySeatGroup.label}) completed!`
              : `${selectedBySeatGroup.label} paid ($${selectedBySeatGroup.due.toFixed(2)}) · receipt queued`,
          );
          onPaid?.(
            {
              ...order,
              ...paidOrder,
              paymentStatus:
                paidOrder.paymentStatus || (settled ? "PAID" : "PARTIAL"),
              status: paidOrder.status || order.status,
              partyName: seatParty,
              guestName: seatParty,
            },
            {
              seatNumber: selectedBySeatGroup.seatNumber,
              seatNumbers: Array.isArray(selectedBySeatGroup.seatNumbers)
                ? selectedBySeatGroup.seatNumbers
                : selectedBySeatGroup.seatNumber != null
                  ? [selectedBySeatGroup.seatNumber]
                  : undefined,
              fromTab: "by_seat",
            },
          );
        } else {
          toast.error(json.message || "Seat payment failed");
        }
        return;
      }

      const liveSynced =
        !isSeatPayMode && billMode === "split"
          ? paymentSplits.map(syncRowTenders)
          : [];
      const liveActiveSynced = liveSynced.filter((row) =>
        isSplitRowActive(row, splitMode),
      );

      if (!isSeatPayMode && billMode === "split") {
        if (splitMode === "by_items") {
          const unassigned = getUnassignedItemUnitsCount(
            order?.items || [],
            paymentSplits,
          );
          if (unassigned > 0) {
            toast.error(
              `Assign all remaining items (${unassigned}) before completing payment.`,
            );
            return;
          }
          if (liveActiveSynced.length < 1) {
            toast.error("Assign items to at least one payer before completing payment.");
            return;
          }
        }
        const liveValid =
          giftCoversSplitBill ||
          (liveActiveSynced.length >= 1 &&
            Math.abs(
              splitDue -
                round2(
                  liveActiveSynced.reduce(
                    (s, r) => s + (parseFloat(r.amount) || 0),
                    0,
                  ),
                ),
            ) < 0.01 &&
            liveActiveSynced.every((row) => isRowReady(row)));
        if (!liveValid) {
          toast.error(
            "Complete all split payers so amounts equal the total due.",
          );
          return;
        }
        if (
          includeServiceCharge &&
          liveActiveSynced.some((r) => (Number(r.tipAmount) || 0) > 0)
        ) {
          toast.error(SERVICE_CHARGE_NO_TIP_MESSAGE);
          return;
        }
      } else if (includeServiceCharge && autoTip > 0) {
        toast.error(SERVICE_CHARGE_NO_TIP_MESSAGE);
        return;
      }

      setIsSubmitting(true);

      let giftCardUsedAmount =
        giftCardBalance !== null
          ? round2(
              giftCardUsedPreview +
                (!includeServiceCharge ? giftCardTipPreview : 0),
            )
          : 0;
      const partyName = guestName.trim() || null;

      let tip = 0;
      let tipMethodResolved = null;
      let resolvedCashAmount = 0;
      let resolvedCardAmount = 0;
      let resolvedPaymentMethod = paymentMethod;
      let selectedCardForPayload = selectedCardType;
      let splitsPayload = null;

      if (!isSeatPayMode && billMode === "split") {
        if (giftCardUsedAmount > 0 && splitDue < 0.01) {
          tip = 0;
          splitsPayload = null;
          resolvedCashAmount = 0;
          resolvedCardAmount = 0;
          resolvedPaymentMethod = "Gift Card";
          selectedCardForPayload = "";
        } else {
          splitsPayload = liveActiveSynced.flatMap((row) => {
            const seatNumbers =
              Array.isArray(row.seatNumbers) && row.seatNumbers.length
                ? row.seatNumbers
                : row.seatNumber !== undefined && row.seatNumber !== null
                  ? [row.seatNumber]
                  : null;
            const baseSeatNumber =
              row.seatNumber === undefined || row.seatNumber === null
                ? seatNumbers?.[0] ?? null
                : Number.isFinite(Number(row.seatNumber))
                  ? Number(row.seatNumber)
                  : null;
            const baseItemRefs =
              Array.isArray(row.itemRefs) && row.itemRefs.length > 0
                ? row.itemRefs
                : undefined;
            const rowAmount = round2(parseFloat(row.amount) || 0);
            const rowLocked = Array.isArray(row.lockedCards)
              ? row.lockedCards.filter((c) => (Number(c?.amount) || 0) > 0)
              : [];
            const rowLockedSum = round2(
              rowLocked.reduce((s, c) => s + (Number(c.amount) || 0), 0),
            );
            const rowTotalCard = round2(Number(row.cardAmount) || 0);
            const rowCurrentCard = round2(Math.max(0, rowTotalCard - rowLockedSum));
            const rowCard2Type = String(row.cardType || "").trim();
            if (rowLocked.length > 0) {
              const rowName = String(row.name || "").trim() || "Bill";
              const entries = [];
              let remainingDue = rowAmount;
              for (const lc of rowLocked) {
                const lcAmt = round2(Number(lc.amount) || 0);
                const lcDue = round2(Math.min(lcAmt, remainingDue));
                remainingDue = round2(Math.max(0, remainingDue - lcDue));
                const lcType = String(lc.cardType || "").trim() || null;
                entries.push({
                  name: `${rowName} (${lcType || "Card"})`,
                  amount: lcDue,
                  method: "Card",
                  cardType: lcType,
                  seatNumber: baseSeatNumber,
                  seatNumbers,
                  itemRefs: baseItemRefs,
                  cashAmount: 0,
                  cardAmount: lcAmt,
                  giftAmount: 0,
                  tipAmount: 0,
                  tipMethod: null,
                });
              }
              if (
                rowCurrentCard > 0 ||
                (Number(row.cashAmount) || 0) > 0 ||
                (Number(row.giftAmount) || 0) > 0
              ) {
                entries.push({
                  name: `${rowName} (${rowCard2Type || row.method || "Card"})`,
                  amount: remainingDue,
                  method: row.method,
                  cardType: rowCurrentCard > 0 ? rowCard2Type || null : null,
                  seatNumber: baseSeatNumber,
                  seatNumbers,
                  itemRefs: baseItemRefs,
                  cashAmount: round2(Number(row.cashAmount) || 0),
                  cardAmount: rowCurrentCard,
                  giftAmount: round2(Number(row.giftAmount) || 0),
                  tipAmount: round2(Number(row.tipAmount) || 0),
                  tipMethod: row.tipAmount > 0 ? row.tipMethod : null,
                });
              }
              return entries;
            }
            return [
              {
                name: String(row.name || "").trim(),
                amount: rowAmount,
                method: row.method,
                cardType:
                  rowTotalCard > 0 ? rowCard2Type || null : null,
                seatNumber: baseSeatNumber,
                seatNumbers,
                itemRefs: baseItemRefs,
                cashAmount: round2(Number(row.cashAmount) || 0),
                cardAmount: rowTotalCard,
                giftAmount: round2(Number(row.giftAmount) || 0),
                tipAmount: round2(Number(row.tipAmount) || 0),
                tipMethod: row.tipAmount > 0 ? row.tipMethod : null,
              },
            ];
          });
          const splitGiftTotal = round2(
            splitsPayload.reduce((s, r) => s + (Number(r.giftAmount) || 0), 0),
          );
          if (splitGiftTotal > 0) {
            // Prefer per-seat gift totals when splitting by seat / merge groups
            giftCardUsedAmount = round2(
              Math.max(giftCardUsedAmount, splitGiftTotal),
            );
          }
          tip = round2(
            splitsPayload.reduce((s, r) => s + (Number(r.tipAmount) || 0), 0),
          );
          tipMethodResolved =
            tip > 0
              ? [
                  ...new Set(
                    splitsPayload
                      .filter((s) => (Number(s.tipAmount) || 0) > 0)
                      .map((s) => s.tipMethod)
                      .filter(Boolean),
                  ),
                ].join(" + ") || null
              : null;
          resolvedCashAmount = round2(
            splitsPayload.reduce((s, row) => s + Number(row.cashAmount || 0), 0),
          );
          resolvedCardAmount = round2(
            splitsPayload.reduce((s, row) => s + Number(row.cardAmount || 0), 0),
          );
          const methodParts = [
            ...new Set(
              splitsPayload.map((s) =>
                s.method === "Card" && s.cardType
                  ? `Card - ${s.cardType}`
                  : s.method === "Cash + Card" && s.cardType
                    ? `Card - ${s.cardType} + Cash`
                    : s.method,
              ),
            ),
          ];
          resolvedPaymentMethod =
            methodParts.length <= 3
              ? `Split (${splitsPayload.length}) · ${methodParts.join(" + ")}`
              : `Split (${splitsPayload.length})`;
          if (giftCardUsedAmount > 0) {
            resolvedPaymentMethod = `${resolvedPaymentMethod} + Gift Card`;
          }
          const firstCard = splitsPayload.find(
            (s) => (Number(s.cardAmount) || 0) > 0 && s.cardType,
          );
          selectedCardForPayload = firstCard?.cardType || "";
        }
      } else {
        tip = includeServiceCharge ? 0 : autoTip;
        tipMethodResolved = tip > 0 ? tipMethod : null;
        resolvedCashAmount = lockedCash;
        resolvedCardAmount = lockedCard;
        const parts = [];

        if (giftCardUsedAmount > 0) parts.push("Gift Card");

        if (paymentMethod === "Card") {
          const cardPortion = round2(
            Math.min(cardPayAmount, effectiveCardDue),
          );
          resolvedCardAmount = round2(lockedCard + cardPortion);
          if (resolvedCardAmount > 0) {
            if (lockedCards.length > 0) {
              const typeLabels = [
                ...lockedCards.map((c) => `Card - ${c.cardType}`),
                ...(cardPortion > 0
                  ? [selectedCardType ? `Card - ${selectedCardType}` : "Card"]
                  : []),
              ];
              parts.push([...new Set(typeLabels)].join(" + "));
            } else {
              parts.push(
                selectedCardType ? `Card - ${selectedCardType}` : "Card",
              );
            }
          }
          if (lockedCash > 0) parts.push("Cash");
          if (tip > 0 && resolvedCardAmount > 0) {
            resolvedCardAmount = round2(resolvedCardAmount + tip);
          } else if (tip > 0 && lockedCash > 0) {
            resolvedCashAmount = round2(lockedCash + tip);
          }
          if (!isSeatPayMode && lockedCards.length > 0) {
            const entries = lockedCards.map((c, idx) => ({
              name: `Card ${idx + 1} (${c.cardType})`,
              amount: round2(Number(c.amount) || 0),
              method: "Card",
              cardType: c.cardType,
              cashAmount: 0,
              cardAmount: round2(Number(c.amount) || 0),
              giftAmount: 0,
              tipAmount: 0,
              tipMethod: null,
            }));
            if (cardPortion > 0 || lockedCash > 0) {
              entries.push({
                name: `Card ${entries.length + 1} (${selectedCardType || "Card"})`,
                amount: cardPortion,
                method: lockedCash > 0 ? "Cash + Card" : "Card",
                cardType: selectedCardType || null,
                cashAmount: lockedCash,
                cardAmount: round2(cardPortion + tip),
                giftAmount: 0,
                tipAmount: tip,
                tipMethod: tip > 0 ? "Card" : null,
              });
            }
            splitsPayload = entries;
            selectedCardForPayload =
              selectedCardType ||
              lockedCards[lockedCards.length - 1]?.cardType ||
              "";
          }
        } else if (paymentMethod === "Cash") {
          const cashPortion = Number.isFinite(parsedCashAmount)
            ? round2(Math.min(cashPayAmount, effectiveCashDue))
            : round2(effectiveCashDue);
          resolvedCashAmount = round2(lockedCash + cashPortion);
          if (resolvedCashAmount > 0 || giftCardUsedAmount <= 0) {
            parts.push("Cash");
          }
          if (lockedCard > 0) {
            parts.push(
              selectedCardType ? `Card - ${selectedCardType}` : "Card",
            );
          }
          if (tip > 0) {
            resolvedCashAmount = round2(resolvedCashAmount + tip);
          }
        } else if (paymentMethod === "GiftCard") {
          if (lockedCard > 0) {
            parts.push(
              selectedCardType ? `Card - ${selectedCardType}` : "Card",
            );
          }
          if (lockedCash > 0) parts.push("Cash");
          if (remainingAfterGift > 0) {
            resolvedCashAmount = round2(lockedCash + remainingAfterGift + tip);
            if (!parts.includes("Cash")) parts.push("Cash");
          } else if (tip > 0) {
            if (lockedCash > 0) {
              resolvedCashAmount = round2(lockedCash + tip);
            } else if (lockedCard > 0) {
              resolvedCardAmount = round2(lockedCard + tip);
            } else {
              resolvedCashAmount = tip;
              parts.push("Cash");
            }
          }
        }

        if (parts.length === 0) {
          resolvedPaymentMethod =
            giftCardUsedAmount > 0
              ? "Gift Card"
              : paymentMethod === "GiftCard"
                ? "Cash"
                : paymentMethod;
        } else if (parts.length === 1) {
          resolvedPaymentMethod = parts[0];
        } else {
          resolvedPaymentMethod = parts.join(" + ");
        }

        const payableTotalWithTip = round2(total + tip);
        if (resolvedCardAmount > 0) {
          const maxCard = round2(
            Math.max(
              0,
              payableTotalWithTip - resolvedCashAmount - giftCardUsedAmount,
            ),
          );
          resolvedCardAmount = Math.min(resolvedCardAmount, maxCard);
        }
      }

      const paymentPayload = {
        orderId: order._id,
        amount: total,
        method: resolvedPaymentMethod,
        sessionId: resolvedSessionId || undefined,
        tipAmount:
          !splitsPayload && giftCardTipPreview > 0 && !includeServiceCharge
            ? round2(tip + giftCardTipPreview)
            : tip,
        tipMethod:
          !splitsPayload && giftCardTipPreview > 0 && !includeServiceCharge
            ? tip > 0
              ? tipMethodResolved
              : "Gift Card"
            : tip > 0
              ? tipMethodResolved
              : null,
        discountTotal: discountAmount,
        discountCode: appliedDiscount ? appliedDiscount.code : null,
        discountPercent:
          appliedDiscount?.type === "%"
            ? Number(appliedDiscount.value)
            : subtotal > 0 && discountAmount > 0
              ? Math.round((discountAmount / subtotal) * 1000) / 10
              : null,
        guestName: partyName,
        partyName,
        guestCount: order.guestCount ?? null,
        cashAmount: resolvedCashAmount,
        cardAmount: resolvedCardAmount,
        applyServiceCharge: Boolean(includeServiceCharge),
        serviceChargeTotal: includeServiceCharge ? serviceChargeTotal : 0,
        serviceChargeName: includeServiceCharge ? serviceChargeName : null,
      };

      if (isSeatPayMode) {
        paymentPayload.seatPayment = true;
        paymentPayload.seatNumber =
          seatPayNumber == null ? "table" : seatPayNumber;
      }

      if (!isSeatPayMode && splitsPayload) {
        paymentPayload.paymentSplits = splitsPayload;
      }

      if (resolvedCardAmount > 0 && selectedCardForPayload) {
        paymentPayload.cardType = selectedCardForPayload;
      }

      if (giftCardBalance !== null && giftCardUsedAmount > 0) {
        paymentPayload.giftCardCode = giftCardCode.trim().toUpperCase();
        paymentPayload.giftCardUsedAmount = giftCardUsedAmount;
        paymentPayload.splitAmount = round2(
          Math.max(0, total - giftCardUsedPreview),
        );
      }

      const res = await fetch("/api/sales/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(paymentPayload),
      });
      const json = await res.json();
      if (json.success) {
        const paidOrder = json.data || {};
        const slipCount =
          Array.isArray(paidOrder.printJobIds) &&
          paidOrder.printJobIds.length > 1
            ? paidOrder.printJobIds.length
            : Array.isArray(splitsPayload) && splitsPayload.length > 1
              ? splitsPayload.length
              : 0;
        if (paidOrder.paymentStatus !== "PARTIAL") {
          toast.success(
            slipCount > 1
              ? `Payment collected · ${slipCount} receipt slips queued`
              : "Payment collected successfully!",
          );
        }

        const updatedOrder = {
          ...order,
          ...paidOrder,
          paymentStatus:
            paidOrder.paymentStatus ||
            (isSeatPayMode ? "PARTIAL" : "PAID"),
          status: paidOrder.status || order.status,
          paymentMethod: paidOrder.paymentMethod || resolvedPaymentMethod,
          paymentSplits: paidOrder.paymentSplits || splitsPayload || [],
          tipAmount: paidOrder.tipAmount ?? tip,
          tipMethod:
            paidOrder.tipMethod ?? (tip > 0 ? tipMethodResolved : null),
          discountTotal: paidOrder.discountTotal ?? discountAmount,
          discountCode:
            paidOrder.discountCode ??
            (appliedDiscount ? appliedDiscount.code : null),
          totalAmount: paidOrder.totalAmount ?? orderBillTotal,
          subTotal: paidOrder.subTotal ?? subtotal,
          taxTotal: paidOrder.taxTotal ?? totalTax,
          serviceChargeTotal:
            paidOrder.serviceChargeTotal ?? serviceChargeTotal,
          serviceChargeName:
            paidOrder.serviceChargeName ?? serviceChargeName ?? null,
          giftcardCode:
            paidOrder.giftcardCode ??
            (giftCardUsedAmount > 0
              ? giftCardCode.trim().toUpperCase()
              : null),
          giftcardUsedAmount:
            paidOrder.giftcardUsedAmount ?? giftCardUsedAmount,
          cashAmount:
            paidOrder.cashAmount != null
              ? paidOrder.cashAmount
              : resolvedCashAmount,
          cardAmount:
            paidOrder.cardAmount != null
              ? paidOrder.cardAmount
              : resolvedCardAmount,
          guestName: partyName,
          partyName,
          guestCount: order.guestCount ?? null,
        };

        onPaid?.(updatedOrder);
      } else {
        toast.error(json.message || "Payment failed");
      }
    } catch {
      toast.error("Failed to process payment.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentCardContribution =
    paymentMethod === "Card"
      ? round2(lockedCard + Math.min(cardPayAmount, effectiveCardDue))
      : lockedCard;
  const currentCashContribution =
    paymentMethod === "Cash"
      ? round2(
          lockedCash +
            (Number.isFinite(parsedCashAmount)
              ? Math.min(cashPayAmount, effectiveCashDue)
              : 0),
        )
      : lockedCash;

  const historyRemainingDue = (() => {
    if (paymentMethod === "GiftCard") return remainingAfterGift;
    if (paymentMethod === "Card") {
      if (cashSplitAmount > 0) return cashSplitAmount;
      return round2(
        Math.max(
          0,
          total -
            giftUsed -
            lockedCash -
            lockedCard -
            Math.min(cardPayAmount, effectiveCardDue),
        ),
      );
    }
    if (paymentMethod === "Cash") {
      if (cardSplitFromCash > 0) return cardSplitFromCash;
      return round2(
        Math.max(
          0,
          total -
            giftUsed -
            lockedCard -
            lockedCash -
            (Number.isFinite(parsedCashAmount)
              ? Math.min(cashPayAmount, effectiveCashDue)
              : 0),
        ),
      );
    }
    return afterLocks;
  })();

  const fullPayNeedsExplicitTender =
    (paymentMethod === "Card" &&
      effectiveCardDue > 0.009 &&
      !Number.isFinite(parsedCardAmount)) ||
    (paymentMethod === "Cash" &&
      effectiveCashDue > 0.009 &&
      !Number.isFinite(parsedCashAmount));

  const totalsBaseOrder = {
    ...order,
    subTotal: subtotal,
    discountTotal: discountAmount,
    taxTotal: totalTax,
    serviceChargeTotal,
    totalAmount: orderBillTotal,
  };

  const bySeatValid =
    billMode === "by_seat" &&
    Boolean(selectedBySeatGroup) &&
    !selectedBySeatGroup.paid &&
    selectedBySeatGroup.due > 0.009 &&
    isRowReady(bySeatEffectiveRow);

  const completeDisabled =
    isSubmitting ||
    staffDiscountLoading ||
    (isSeatPayMode
      ? total < 0.01 ||
        fullPayNeedsExplicitTender ||
        (includeServiceCharge && autoTip > 0) ||
        (includeServiceCharge &&
          giftCardBalance !== null &&
          Number(giftCardUseAmount) > afterLocks + 0.009) ||
        (paymentMethod === "GiftCard" && giftCardBalance === null) ||
        (paymentMethod === "GiftCard" && remainingAfterGift > 0) ||
        (paymentMethod === "Cash" && cardSplitFromCash > 0) ||
        (paymentMethod === "Card" && cashSplitAmount > 0) ||
        (paymentMethod === "Card" &&
          currentCardContribution > 0 &&
          !selectedCardType)
      : billMode === "by_seat"
        ? !bySeatValid ||
          (includeServiceCharge &&
            (Number(bySeatSyncedRow?.tipAmount) || 0) > 0)
        : billMode === "split"
        ? !splitsValid ||
          (includeServiceCharge &&
            activeSyncedSplits.some((r) => (Number(r.tipAmount) || 0) > 0))
        : fullPayNeedsExplicitTender ||
          (includeServiceCharge && autoTip > 0) ||
          (includeServiceCharge &&
            giftCardBalance !== null &&
            Number(giftCardUseAmount) > afterLocks + 0.009) ||
          (paymentMethod === "GiftCard" && giftCardBalance === null) ||
          (paymentMethod === "GiftCard" && remainingAfterGift > 0) ||
          (paymentMethod === "Cash" && cardSplitFromCash > 0) ||
          (paymentMethod === "Card" && cashSplitAmount > 0) ||
          (paymentMethod === "Card" &&
            currentCardContribution > 0 &&
            !selectedCardType));

  // Receipt display (right column) — CustomerReceipt preview
  const isBySeatSelected =
    !isSeatPayMode && billMode === "by_seat" && Boolean(selectedBySeatGroup);

  const selectedSeatNumbers = isSeatPayMode
    ? [seatPayNumber]
    : isBySeatSelected
      ? [selectedBySeatGroup.seatNumber]
      : billMode === "split" &&
          selectedSplit &&
          Array.isArray(selectedSplit.seatNumbers) &&
          selectedSplit.seatNumbers.length
        ? selectedSplit.seatNumbers
        : billMode === "split" &&
            selectedSplit &&
            selectedSplit.seatNumber !== undefined &&
            selectedSplit.seatNumber !== null
          ? [selectedSplit.seatNumber]
          : isRemainingPayMode && openReceiptSeatKey != null
            ? [
                unsettledSeatNumbers.find(
                  (n) => seatKey(n) === openReceiptSeatKey,
                ) ?? unsettledSeatNumbers[0],
              ]
            : null;

  const showItemFilteredReceipt =
    !isSeatPayMode &&
    billMode === "split" &&
    splitMode === "by_items" &&
    selectedSplit &&
    Array.isArray(selectedSplit.itemRefs) &&
    selectedSplit.itemRefs.length > 0;

  const showSeatFilteredReceipt =
    isSeatPayMode ||
    isBySeatSelected ||
    (Array.isArray(selectedSeatNumbers) && selectedSeatNumbers.length > 0);

  const showRemainingSeatAccordions =
    isRemainingPayMode &&
    billMode !== "by_seat" &&
    remainingSeatDueRows.length > 0;

  const buildSeatReceiptPreview = (seatNum, splitRow = null) => {
    const items = filterItemsBySeat(order?.items || [], seatNum);
    const totals = proportionalOrderTotalsForItems(totalsBaseOrder, items);
    const synced = splitRow ? syncRowTenders(splitRow) : null;
    const due = splitRow
      ? round2(parseFloat(splitRow.amount) || 0)
      : Math.max(
          0,
          round2(
            getSeatRemainingDue(
              {
                items: order?.items || [],
                totalAmount: orderBillTotal,
                taxTotal: totalTax,
                serviceChargeTotal,
                discountTotal: discountAmount,
                giftcardUsedAmount: 0,
                paymentSplits: order?.paymentSplits || [],
              },
              seatNum,
            )?.due || 0,
          ),
        );
    const tipAmt = synced ? round2(Number(synced.tipAmount) || 0) : 0;
    const cashAmt = synced
      ? round2(Number(synced.cashAmount) || 0)
      : billMode === "full"
        ? 0
        : 0;
    const cardAmt = synced
      ? round2(Number(synced.cardAmount) || 0)
      : billMode === "full"
        ? 0
        : 0;
    const method =
      synced?.method ||
      (paymentMethod === "Card" && selectedCardType
        ? `Card - ${selectedCardType}`
        : paymentMethod === "GiftCard"
          ? "Gift Card"
          : paymentMethod);
    const label = formatSeatLabel(seatNum);
    const seatParty =
      String(splitRow?.name || "").trim() ||
      String(guestName || "").trim() ||
      label;
    const previewOrder = {
      ...order,
      items: order.items || [],
      subTotal: Number(totals.subTotal || 0),
      taxTotal: Number(totals.taxTotal || 0),
      discountTotal: Number(totals.discountTotal || 0),
      discountCode: appliedDiscount?.code || order.discountCode,
      serviceChargeTotal: Number(totals.serviceChargeTotal || 0),
      serviceChargeName,
      totalAmount: due > 0 ? due : Number(totals.totalAmount || 0),
      tipAmount: tipAmt,
      tipMethod: tipAmt > 0 ? synced?.tipMethod || null : null,
      giftcardUsedAmount: 0,
      cashAmount: cashAmt,
      cardAmount: cardAmt,
      paymentMethod: method,
      guestName: seatParty,
      partyName: seatParty,
      taxBreakdown: totals.taxBreakdown || order.taxBreakdown,
    };
    const jobMetadata = {
      isSplitReceipt: true,
      filterReceiptBySeat: true,
      totalsAlreadyScoped: true,
      splitSeatNumber: seatNum,
      splitSeatNumbers: [seatNum],
      splitName: seatParty,
      splitAmount: due,
      splitMethod: method,
      paymentMethod: method,
      cashAmount: cashAmt,
      cardAmount: cardAmt,
      tipAmount: tipAmt,
      giftcardUsedAmount: 0,
    };
    return { seatNumber: seatNum, key: seatKey(seatNum), label, due, previewOrder, jobMetadata };
  };

  const remainingReceiptBundles = showRemainingSeatAccordions
    ? remainingSeatDueRows.map((row) => {
        const splitRow =
          billMode === "split"
            ? paymentSplits.find((s) => {
                const seats =
                  Array.isArray(s.seatNumbers) && s.seatNumbers.length
                    ? s.seatNumbers
                    : s.seatNumber !== undefined
                      ? [s.seatNumber]
                      : [];
                return seats.some((n) => seatKey(n) === row.key);
              })
            : null;
        return buildSeatReceiptPreview(row.seatNumber, splitRow);
      })
    : [];

  const receiptItems = showItemFilteredReceipt
    ? filterItemsBySplitRefs(order.items || [], selectedSplit.itemRefs)
    : showSeatFilteredReceipt
      ? selectedSeatNumbers.length > 1
        ? filterItemsBySeats(order.items || [], selectedSeatNumbers)
        : filterItemsBySeat(order.items || [], selectedSeatNumbers[0])
      : order.items || [];

  const receiptTotals =
    showItemFilteredReceipt || showSeatFilteredReceipt
      ? proportionalOrderTotalsForItems(totalsBaseOrder, receiptItems)
      : {
          subTotal: subtotal,
          discountTotal: discountAmount,
          taxTotal: totalTax,
          serviceChargeTotal,
          totalAmount: orderBillTotal,
        };

  const receiptGift = isSeatPayMode
    ? round2(giftUsed + giftCardTipPreview)
    : isBySeatSelected
      ? round2(Number(bySeatSyncedRow?.giftAmount) || 0)
      : (showItemFilteredReceipt || showSeatFilteredReceipt) &&
          billMode === "split"
        ? round2(
            giftUsed *
              (subtotal > 0 ? receiptTotals.subTotal / subtotal : 1),
          )
        : round2(giftUsed + giftCardTipPreview);

  const receiptTip = isSeatPayMode
    ? round2(autoTip + giftCardTipPreview)
    : isBySeatSelected
      ? round2(Number(bySeatSyncedRow?.tipAmount) || 0)
      : (showItemFilteredReceipt || showSeatFilteredReceipt) &&
          billMode === "split"
        ? round2(Number(selectedSynced?.tipAmount) || 0)
        : billMode === "full"
          ? round2(autoTip + giftCardTipPreview)
          : round2(
              syncedSplits.reduce((s, r) => s + (Number(r.tipAmount) || 0), 0),
            );

  const receiptTipMethod =
    receiptTip > 0
      ? giftCardTipPreview > 0 && autoTip <= 0 && (isSeatPayMode || billMode === "full")
        ? "Gift Card"
        : tipMethod
      : null;

  const receiptCash = isSeatPayMode
    ? currentCashContribution +
      (paymentMethod === "Cash" && autoTip > 0 ? autoTip : 0)
    : isBySeatSelected
      ? Number(bySeatSyncedRow?.cashAmount) || 0
      : (showItemFilteredReceipt || showSeatFilteredReceipt) &&
          billMode === "split"
        ? Number(selectedSynced?.cashAmount) || 0
        : currentCashContribution;
  const receiptCard = isSeatPayMode
    ? currentCardContribution +
      (paymentMethod === "Card" && autoTip > 0 ? autoTip : 0)
    : isBySeatSelected
      ? Number(bySeatSyncedRow?.cardAmount) || 0
      : (showItemFilteredReceipt || showSeatFilteredReceipt) &&
          billMode === "split"
        ? Number(selectedSynced?.cardAmount) || 0
        : currentCardContribution;

  const previewMethod = isSeatPayMode
    ? paymentMethod === "Card" && selectedCardType
      ? `Card - ${selectedCardType}`
      : paymentMethod === "GiftCard"
        ? "Gift Card"
        : paymentMethod
    : isBySeatSelected
      ? bySeatSyncedRow?.method === "Card" && bySeatSyncedRow?.cardType
        ? `Card - ${bySeatSyncedRow.cardType}`
        : bySeatSyncedRow?.method || "Card"
      : (showItemFilteredReceipt || showSeatFilteredReceipt) &&
          billMode === "split"
        ? selectedSynced?.method || "Card"
        : paymentMethod === "Card" && selectedCardType
          ? `Card - ${selectedCardType}`
          : paymentMethod;

  const currentBillPartyName = (() => {
    if (isBySeatSelected) {
      return String(bySeatRow.name || "").trim();
    }
    if (billMode === "split" && selectedSplit) {
      return String(selectedSplit.name || "").trim();
    }
    return String(guestName || "").trim();
  })();

  const currentBillPartyFallback = isSeatPayMode
    ? seatPayLabel
    : isBySeatSelected
      ? selectedBySeatGroup.label
      : billMode === "split"
        ? seatsLabelForRow(selectedSplit) ||
          String(selectedSplit?.name || "").trim()
        : order.partyName || order.guestName || "";

  const receiptPartyName =
    currentBillPartyName || currentBillPartyFallback || "";

  const receiptPreviewOrder = {
    ...order,
    items: order.items || [],
    subTotal: Number(receiptTotals.subTotal || 0),
    taxTotal: Number(receiptTotals.taxTotal || 0),
    discountTotal: Number(receiptTotals.discountTotal || 0),
    discountCode: appliedDiscount?.code || order.discountCode,
    serviceChargeTotal: Number(receiptTotals.serviceChargeTotal || 0),
    serviceChargeName,
    totalAmount: isSeatPayMode
      ? total
      : isBySeatSelected
        ? selectedBySeatGroup.due
        : Number(receiptTotals.totalAmount || 0),
    tipAmount: receiptTip,
    tipMethod: receiptTipMethod,
    giftcardUsedAmount: receiptGift,
    cashAmount: receiptCash,
    cardAmount: receiptCard,
    paymentMethod: previewMethod,
    paymentSplits:
      billMode !== "split" && lockedCards.length > 0
        ? [
            ...lockedCards.map((c) => ({
              method: "Card",
              cardType: c.cardType,
              cardAmount: round2(Number(c.amount) || 0),
            })),
            ...(paymentMethod === "Card" &&
            Math.min(cardPayAmount, effectiveCardDue) > 0
              ? [
                  {
                    method: "Card",
                    cardType: selectedCardType || "",
                    cardAmount: round2(
                      Math.min(cardPayAmount, effectiveCardDue) + receiptTip,
                    ),
                  },
                ]
              : []),
          ]
        : order.paymentSplits,
    guestName: receiptPartyName || order.guestName,
    partyName: receiptPartyName || order.partyName || order.guestName,
    taxBreakdown: receiptTotals.taxBreakdown || order.taxBreakdown,
  };

  const buildPreviewCardBreakdown = (rowObj, syncedObj) => {
    const locked = Array.isArray(rowObj?.lockedCards)
      ? rowObj.lockedCards.filter((c) => (Number(c?.amount) || 0) > 0)
      : [];
    if (locked.length === 0) return [];
    const lockedSum = round2(
      locked.reduce((s, c) => s + (Number(c.amount) || 0), 0),
    );
    const totalCard = round2(Number(syncedObj?.cardAmount) || 0);
    const currentCard = round2(Math.max(0, totalCard - lockedSum));
    const finalType = String(rowObj?.cardType || "").trim() || "Card";
    return [
      ...locked.map((c) => ({
        cardType: String(c.cardType || "Card").trim() || "Card",
        amount: round2(Number(c.amount) || 0),
      })),
      ...(currentCard > 0 ? [{ cardType: finalType, amount: currentCard }] : []),
    ];
  };

  const previewCardBreakdown = isSeatPayMode
    ? buildPreviewCardBreakdown(
        { lockedCards, cardType: selectedCardType },
        { cardAmount: receiptCard },
      )
    : isBySeatSelected
      ? buildPreviewCardBreakdown(bySeatEffectiveRow, bySeatSyncedRow)
      : billMode === "split" && selectedSplit
        ? buildPreviewCardBreakdown(selectedSplit, selectedSynced)
        : [];

  const receiptJobMetadata = showItemFilteredReceipt
    ? {
        isSplitReceipt: true,
        filterReceiptByItems: true,
        splitItemRefs: selectedSplit.itemRefs,
        totalsAlreadyScoped: true,
        splitName: receiptPartyName,
        splitAmount: round2(parseFloat(selectedSplit?.amount) || 0),
        splitMethod: previewMethod,
        paymentMethod: previewMethod,
        cashAmount: receiptCash,
        cardAmount: receiptCard,
        tipAmount: receiptTip,
        giftcardUsedAmount: receiptGift,
        ...(previewCardBreakdown.length >= 2
          ? { cardBreakdown: previewCardBreakdown }
          : {}),
      }
    : showSeatFilteredReceipt
    ? {
        isSplitReceipt: true,
        filterReceiptBySeat: true,
        totalsAlreadyScoped: true,
        splitSeatNumber:
          selectedSeatNumbers.length === 1 ? selectedSeatNumbers[0] : null,
        splitSeatNumbers: selectedSeatNumbers,
        splitName: receiptPartyName,
        splitAmount: isSeatPayMode
          ? total
          : isBySeatSelected
            ? selectedBySeatGroup.due
            : round2(parseFloat(selectedSplit?.amount) || 0),
        splitMethod: previewMethod,
        paymentMethod: previewMethod,
        cashAmount: receiptCash,
        cardAmount: receiptCard,
        tipAmount: receiptTip,
        giftcardUsedAmount: receiptGift,
        ...(previewCardBreakdown.length >= 2
          ? { cardBreakdown: previewCardBreakdown }
          : {}),
      }
    : null;

  const canUnmerge =
    selectedSplit &&
    ((Array.isArray(selectedSplit.mergedFrom) &&
      selectedSplit.mergedFrom.length > 0) ||
      (Array.isArray(selectedSplit.seatNumbers) &&
        selectedSplit.seatNumbers.length > 1));
  return (
    <>
      <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface-muted">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <SalesNavMenuButton />
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-destructive px-3 text-sm font-bold text-white hover:bg-destructive-hover"
            >
              <ArrowLeft className="h-4 w-4" />
              {backLabel}
            </button>
          </div>
          <div className="min-w-0 flex-1 text-center px-2">
            <h1 className="text-base font-black tracking-tight text-foreground sm:text-lg">
              Payment
            </h1>
            {isSeatPayMode ? (
              <p className="text-[11px] font-bold text-muted-foreground truncate">
                {seatPayLabel} · Pay in full
              </p>
            ) : isRemainingPayMode ? (
              <p className="text-[11px] font-bold text-muted-foreground truncate">
                Remaining seats ·{" "}
                {billMode === "by_seat"
                  ? "By seat"
                  : billMode === "split"
                    ? "Equal split"
                    : "Pay remaining"}
              </p>
            ) : null}
          </div>
          <div className="shrink-0 text-right">
            {order.orderNumber ? (
              <span className="inline-flex items-center rounded-xl border border-border bg-surface-muted px-3 py-1.5 text-base font-black tabular-nums text-foreground sm:text-lg">
                #{order.orderNumber}
              </span>
            ) : (
              <span className="text-sm font-bold text-muted-foreground">—</span>
            )}
          </div>
        </header>

        {/* Body: 3 columns */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto pb-[calc(5.25rem+env(safe-area-inset-bottom))] custom-scrollbar sm:pb-[calc(5.75rem+env(safe-area-inset-bottom))] lg:flex-row lg:overflow-hidden lg:pb-0">
          {/* LEFT — History / Split groups */}
          <aside className="flex w-full shrink-0 flex-col border-b border-border bg-surface lg:min-h-0 lg:w-[280px] lg:overflow-hidden lg:border-b-0 lg:border-r xl:w-[320px]">
            <div className="shrink-0 border-b border-border px-4 py-3">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-foreground">
                {billMode === "by_seat"
                  ? "Seat payments"
                  : billMode === "split"
                    ? "Payment groups"
                    : isRemainingPayMode
                      ? "Remaining seats"
                      : "Payment history"}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-foreground">
                {billMode === "by_seat"
                  ? "Select an unpaid seat to pay"
                  : billMode === "split"
                    ? "Select a seat/group to configure tender"
                    : isRemainingPayMode
                      ? "Tap a seat to preview its receipt"
                      : "Live tender breakdown"}
              </p>
            </div>
            <div className="space-y-2 p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-[calc(6.25rem+env(safe-area-inset-bottom))] custom-scrollbar">
              {billMode === "by_seat" ? (
                <>
                  {bySeatGroups.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface-muted p-4 text-center text-xs font-semibold text-foreground">
                      No seats assigned to this order.
                    </div>
                  ) : (
                    bySeatGroups.map((group) => {
                      const isSelected = selectedSeatKey === group.key && !group.paid;
                      return (
                        <button
                          key={group.key}
                          type="button"
                          disabled={group.paid}
                          onClick={() => selectBySeatGroup(group)}
                          className={`w-full rounded-xl border p-3 text-left transition-all ${
                            group.paid
                              ? "cursor-not-allowed border-emerald-200 bg-emerald-50/60 opacity-80"
                              : isSelected
                                ? "border-primary-border/60 bg-primary-soft ring-1 ring-primary/40"
                                : "border-border bg-surface hover:border-primary-border/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p
                              className={`text-sm font-extrabold ${
                                group.paid ? "text-foreground" : "text-foreground"
                              }`}
                            >
                              {group.displayTitle}
                            </p>
                            <span
                              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                                group.paid
                                  ? "bg-emerald-100 text-foreground"
                                  : isSelected
                                    ? "bg-primary-soft text-foreground"
                                    : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {group.paid ? "Paid" : isSelected ? "Paying" : "Due"}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-semibold">
                            <span className="text-muted-foreground">
                              {group.items.length}{" "}
                              {group.items.length === 1 ? "item" : "items"}
                            </span>
                            <span
                              className={`tabular-nums font-bold ${
                                group.paid
                                  ? "text-emerald-700 line-through"
                                  : "text-foreground"
                              }`}
                            >
                              ${(group.paid ? group.share : group.due).toFixed(2)}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                  <div className="mt-2 rounded-xl border border-border bg-surface-muted p-3 text-xs font-bold space-y-1">
                    <div className="flex justify-between text-muted-foreground">
                      <span>Already paid</span>
                      <span className="tabular-nums text-emerald-700">
                        ${priorPaidAmount.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Remaining</span>
                      <span
                        className={`tabular-nums ${
                          total < 0.01 ? "text-emerald-600" : "text-foreground"
                        }`}
                      >
                        ${total.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </>
              ) : billMode === "full" ? (
                <>
                  {isRemainingPayMode ? (
                    <>
                      {priorPaidAmount > 0 ? (
                        <HistoryLine
                          label="Already paid"
                          value={`$${priorPaidAmount.toFixed(2)}`}
                          tone="green"
                        />
                      ) : null}
                      {remainingSeatDueRows.map((row) => {
                        const selected = openReceiptSeatKey === row.key;
                        return (
                          <button
                            key={row.key}
                            type="button"
                            onClick={() => setOpenReceiptSeatKey(row.key)}
                            className={`w-full rounded-xl border p-3 text-left transition-all ${
                              selected
                                ? "border-primary-border/60 bg-primary-soft ring-1 ring-primary/40"
                                : "border-border bg-surface hover:border-border"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-extrabold text-foreground">
                                {row.label}
                              </p>
                              {selected ? (
                                <ChevronUp className="h-4 w-4 text-foreground" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-muted-foreground" />
                              )}
                            </div>
                            <p className="mt-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                              Due ${row.due.toFixed(2)}
                            </p>
                          </button>
                        );
                      })}
                      <HistoryLine
                        label="Remaining due"
                        value={`$${historyRemainingDue.toFixed(2)}`}
                        tone="amber"
                        strong
                      />
                      <div className="mt-1 rounded-xl border border-border bg-surface-muted p-3">
                        <div className="flex justify-between text-sm font-black text-foreground">
                          <span>Pay together</span>
                          <span>${total.toFixed(2)}</span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      {giftUsed > 0 && (
                        <HistoryLine
                          label="Gift card"
                          value={`−$${giftUsed.toFixed(2)}`}
                          tone="green"
                        />
                      )}
                      {lockedCards.length > 0
                        ? lockedCards.map((c, idx) => (
                            <HistoryLine
                              key={`hist-card-${idx}-${c.cardType}`}
                              label={`Card · ${c.cardType}`}
                              value={`$${round2(Number(c.amount) || 0).toFixed(2)}`}
                            />
                          ))
                        : lockedCard > 0 && (
                            <HistoryLine
                              label="Locked card"
                              value={`$${lockedCard.toFixed(2)}`}
                            />
                          )}
                      {lockedCash > 0 && (
                        <HistoryLine
                          label="Locked cash"
                          value={`$${lockedCash.toFixed(2)}`}
                        />
                      )}
                      {paymentMethod === "Card" &&
                        (currentCardContribution > 0 || cashSplitAmount > 0) && (
                          <HistoryLine
                            label={
                              selectedCardType
                                ? `Card · ${selectedCardType}`
                                : "Card (current)"
                            }
                            value={`$${Math.min(cardPayAmount, effectiveCardDue).toFixed(2)}`}
                            tone="orange"
                          />
                        )}
                      {paymentMethod === "Cash" && (
                        <HistoryLine
                          label="Cash (current)"
                          value={`$${(
                            Number.isFinite(parsedCashAmount)
                              ? Math.min(cashPayAmount, effectiveCashDue)
                              : 0
                          ).toFixed(2)}`}
                          tone="emerald"
                        />
                      )}
                      {autoTip > 0 && (
                        <HistoryLine
                          label={`Tip (${tipMethod || "—"})`}
                          value={`$${autoTip.toFixed(2)}`}
                          tone="orange"
                        />
                      )}
                      {giftCardTipPreview > 0 && (
                        <HistoryLine
                          label="Tip (Gift Card)"
                          value={`$${giftCardTipPreview.toFixed(2)}`}
                          tone="green"
                        />
                      )}
                      <HistoryLine
                        label="Remaining due"
                        value={`$${historyRemainingDue.toFixed(2)}`}
                        tone="amber"
                        strong
                      />
                      <div className="mt-3 rounded-xl border border-border bg-surface-muted p-3">
                        <div className="flex justify-between text-sm font-black text-foreground">
                          <span>Bill total</span>
                          <span>${total.toFixed(2)}</span>
                        </div>
                      </div>
                    </>
                  )}
                </>
              ) : giftCoversSplitBill ? (
                <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                  <p className="text-sm font-bold text-green-900">
                    Gift card covers the full bill. No payer groups needed.
                  </p>
                </div>
              ) : (
                paymentSplits.map((row, idx) => {
                  const synced = syncRowTenders(row);
                  const active = isSplitRowActive(row, splitMode);
                  const ready = active && isRowReady(row);
                  const seats = seatsLabelForRow(row);
                  const selected = selectedSplitId === row.id;
                  const mergeChecked = mergeSelectedIds.includes(row.id);
                  const focusSeatReceipt = () => {
                    const seatList =
                      Array.isArray(row.seatNumbers) && row.seatNumbers.length
                        ? row.seatNumbers
                        : row.seatNumber !== undefined
                          ? [row.seatNumber]
                          : [];
                    if (seatList.length) {
                      setOpenReceiptSeatKey(seatKey(seatList[0]));
                    }
                  };
                  const onSelectForEdit = () => {
                    setSelectedSplitId(row.id);
                    focusSeatReceipt();
                  };
                  return (
                    <div
                      key={row.id}
                      className={`rounded-xl border p-3 transition-all ${
                        selected
                          ? "border-primary-border/60 bg-primary-soft ring-1 ring-primary/40"
                          : "border-border bg-surface hover:border-border"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {splitMode === "by_seat" ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleMergeSelect(row.id);
                            }}
                            aria-label={
                              mergeChecked
                                ? "Uncheck for merge"
                                : "Check for merge"
                            }
                            aria-pressed={mergeChecked}
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                              mergeChecked
                                ? "border-primary-border bg-primary text-white"
                                : "border-border bg-surface text-transparent hover:border-primary-border/60"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={onSelectForEdit}
                          aria-pressed={selected}
                          className="min-w-0 flex-1 cursor-pointer text-left outline-none"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-extrabold text-foreground">
                              {String(row.name || "").trim() ||
                                `Payer ${idx + 1}`}
                            </p>
                            <span
                              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                                ready
                                  ? "bg-emerald-100 text-emerald-700"
                                  : !active
                                    ? "bg-surface-muted text-muted-foreground"
                                    : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {ready
                                ? "Ready"
                                : !active
                                  ? splitMode === "by_items"
                                    ? "No items"
                                    : "$0.00"
                                  : "Needs tender"}
                            </span>
                          </div>
                          {seats ? (
                            <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                              {seats}
                            </p>
                          ) : null}
                          {selected ? (
                            <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-foreground">
                              Editing payment
                            </p>
                          ) : null}
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-muted-foreground">
                            <span className="tabular-nums text-foreground">
                              Due $
                              {Number(parseFloat(row.amount) || 0).toFixed(2)}
                            </span>
                            {(Number(synced.giftAmount) || 0) > 0 && (
                              <span>
                                Gift ${Number(synced.giftAmount).toFixed(2)}
                              </span>
                            )}
                            {(Number(synced.cashAmount) || 0) > 0 && (
                              <span>
                                Cash ${Number(synced.cashAmount).toFixed(2)}
                              </span>
                            )}
                            {(Number(synced.cardAmount) || 0) > 0 && (
                              <span>
                                Card ${Number(synced.cardAmount).toFixed(2)}
                                {synced.cardType ? ` · ${synced.cardType}` : ""}
                              </span>
                            )}
                            {(Number(synced.tipAmount) || 0) > 0 && (
                              <span className="text-foreground">
                                Tip ${Number(synced.tipAmount).toFixed(2)}
                              </span>
                            )}
                          </div>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
              {billMode === "split" && !giftCoversSplitBill && (
                <div className="rounded-xl border border-border bg-surface-muted p-3 text-xs font-bold">
                  <div className="flex justify-between text-muted-foreground">
                    <span>Allocated</span>
                    <span className="tabular-nums text-foreground">
                      ${splitAllocated.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between">
                    <span className="text-muted-foreground">Remaining</span>
                    <span
                      className={`tabular-nums ${
                        Math.abs(splitRemaining) < 0.01
                          ? "text-emerald-600"
                          : splitRemaining > 0
                            ? "text-amber-600"
                            : "text-destructive"
                      }`}
                    >
                      ${splitRemaining.toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* MIDDLE — Payment options */}
          <main className="min-w-0 shrink-0 bg-surface-muted lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-[calc(6.25rem+env(safe-area-inset-bottom))] custom-scrollbar">
            <div className="mx-auto max-w-2xl space-y-5 p-4 sm:p-6">
              {!isSeatPayMode ? (
                <div>
                  <p className="mb-3 text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
                    {isRemainingPayMode ? "Remaining seats billing" : "Billing mode"}
                  </p>
                  {isRemainingPayMode ? (
                    <div className="mb-3 rounded-xl border border-primary-border/35 bg-primary-soft px-4 py-3">
                      <p className="text-[11px] font-extrabold uppercase tracking-widest text-foreground">
                        Remaining seats
                      </p>
                      <p className="mt-1 text-sm font-bold text-foreground">
                        {remainingSeatDueRows.map((r) => r.label).join(", ") ||
                          "—"}{" "}
                        · ${total.toFixed(2)} due
                      </p>
                      {priorPaidAmount > 0 ? (
                        <p className="mt-1 text-xs font-semibold text-muted-foreground">
                          Already paid ${priorPaidAmount.toFixed(2)} · empty
                          seats ignored
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setBillMode("full")}
                      className={`min-h-[48px] rounded-xl border-2 px-2 text-xs sm:text-sm font-black uppercase tracking-wide transition-all ${
                        billMode === "full"
                          ? "payment-tab-active border-primary-border bg-primary-soft text-foreground ring-1 ring-primary-border"
                          : "border-border bg-surface text-muted-foreground hover:border-border"
                      }`}
                    >
                      {isRemainingPayMode ? "Pay remaining" : "Pay in full"}
                    </button>
                    <button
                      type="button"
                      disabled={bySeatGroups.length === 0}
                      onClick={() => {
                        if (bySeatGroups.length === 0) {
                          toast.error("No seats found on this order.");
                          return;
                        }
                        setBillMode("by_seat");
                        const firstUnpaid = bySeatGroups.find((g) => !g.paid);
                        if (firstUnpaid) selectBySeatGroup(firstUnpaid);
                      }}
                      className={`min-h-[48px] rounded-xl border-2 px-2 text-xs sm:text-sm font-black uppercase tracking-wide transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                        billMode === "by_seat"
                          ? "payment-tab-active border-primary-border bg-primary-soft text-foreground ring-1 ring-primary-border"
                          : "border-border bg-surface text-muted-foreground hover:border-border"
                      }`}
                    >
                      By Seat
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBillMode("split");
                        if (splitMode !== "custom" && splitMode !== "by_items") {
                          setSplitMode("custom");
                          const rows = buildDefaultCustomSplitRows(
                            defaultSplitSeatCount,
                          );
                          setPaymentSplits(rows);
                          setSelectedSplitId(rows[0]?.id || null);
                          setMergeSelectedIds([]);
                        }
                      }}
                      className={`min-h-[48px] rounded-xl border-2 px-2 text-xs sm:text-sm font-black uppercase tracking-wide transition-all ${
                        billMode === "split"
                          ? "payment-tab-active border-primary-border bg-primary-soft text-foreground ring-1 ring-primary-border"
                          : "border-border bg-surface text-muted-foreground hover:border-border"
                      }`}
                    >
                      Equal Split
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-primary-border/35 bg-primary-soft px-4 py-3">
                  <p className="text-[11px] font-extrabold uppercase tracking-widest text-foreground">
                    Seat payment
                  </p>
                  <p className="mt-1 text-sm font-bold text-foreground">
                    {seatPayLabel} · ${total.toFixed(2)} due · Pay in full only
                  </p>
                </div>
              )}

              {!isSeatPayMode && billMode === "by_seat" ? (
                <div className="space-y-4">
                  {/* Paid vs Unpaid Summary */}
                  <div className="rounded-xl border border-border bg-surface p-3.5 shadow-sm">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg bg-surface-muted px-2 py-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Order Total
                        </p>
                        <p className="mt-0.5 text-base font-black tabular-nums text-foreground">
                          ${orderBillTotal.toFixed(2)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-emerald-50 px-2 py-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                          Already Paid
                        </p>
                        <p className="mt-0.5 text-base font-black tabular-nums text-emerald-700">
                          ${priorPaidAmount.toFixed(2)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-primary-soft px-2 py-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-foreground">
                          Unpaid Left
                        </p>
                        <p className="mt-0.5 text-base font-black tabular-nums text-foreground">
                          ${total.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Seat Cards Grid */}
                  <div className="rounded-xl border border-border bg-surface p-3.5 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
                        Select a seat to checkout
                      </p>
                      <span className="text-[11px] font-bold text-muted-foreground">
                        {bySeatGroups.filter((g) => g.paid).length}/
                        {bySeatGroups.length} Paid
                      </span>
                    </div>

                    {bySeatGroups.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border bg-surface-muted p-6 text-center text-sm font-semibold text-muted-foreground">
                        No seat assignments found on this order.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {bySeatGroups.map((group) => {
                          const isSelected =
                            selectedSeatKey === group.key && !group.paid;
                          return (
                            <button
                              key={group.key}
                              type="button"
                              disabled={group.paid}
                              onClick={() => selectBySeatGroup(group)}
                              className={`group relative flex flex-col justify-between rounded-xl border-2 p-3 text-left transition-all ${
                                group.paid
                                  ? "cursor-not-allowed border-emerald-200 bg-emerald-50/70 opacity-85"
                                  : isSelected
                                    ? "payment-tab-active border-primary-border bg-primary-soft shadow-sm ring-1 ring-primary/30"
                                    : "border-border bg-surface hover:border-primary-border/60 hover:bg-primary-soft"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-[10px] font-extrabold uppercase tracking-wider ${
                                    group.paid
                                      ? "text-emerald-700"
                                      : isSelected
                                        ? "text-foreground"
                                        : "text-muted-foreground"
                                  }`}
                                >
                                  {group.paid
                                    ? "Paid"
                                    : isSelected
                                      ? "Paying now"
                                      : "Due"}
                                </span>
                                {group.paid ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                                ) : isSelected ? (
                                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary" />
                                ) : null}
                              </div>

                              <div className="mt-2 flex items-baseline justify-between gap-1.5">
                                <span
                                  className={`text-sm font-black ${
                                    group.paid
                                      ? "text-emerald-900"
                                      : "text-foreground"
                                  }`}
                                >
                                  {group.displayTitle}
                                </span>
                                <span
                                  className={`text-sm font-black tabular-nums ${
                                    group.paid
                                      ? "text-emerald-700 line-through"
                                      : isSelected
                                        ? "text-foreground"
                                        : "text-foreground"
                                  }`}
                                >
                                  $
                                  {(group.paid ? group.share : group.due).toFixed(
                                    2,
                                  )}
                                </span>
                              </div>

                              <p className="mt-1 text-[11px] font-semibold text-muted-foreground">
                                {group.items.length}{" "}
                                {group.items.length === 1 ? "item" : "items"}
                                {group.paid ? " · Paid" : ""}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Selected Seat Payment Editor */}
                  {selectedBySeatGroup && !selectedBySeatGroup.paid ? (
                    <SplitGroupEditor
                      row={bySeatEffectiveRow}
                      synced={bySeatSyncedRow}
                      splitMode="by_seat"
                      includeServiceCharge={includeServiceCharge}
                      giftCardCode={giftCardCode}
                      setGiftCardCode={setGiftCardCode}
                      giftCardBalance={giftCardBalance}
                      isVerifyingGiftCard={isVerifyingGiftCard}
                      giftCardError={giftCardError}
                      onVerifyGift={verifyGiftCard}
                      onRemoveGift={handleRemoveGiftCard}
                      onUpdate={(patch) =>
                        setBySeatRow((prev) => ({ ...prev, ...patch }))
                      }
                      onSelectMethod={(m) =>
                        setBySeatRow((prev) => ({
                          ...prev,
                          paymentMethod: m,
                          lockedCardAmount: 0,
                          lockedCashAmount: 0,
                          lockedCards: [],
                          cardAmountTendered: "",
                          amountTendered: "",
                          method:
                            m === "Cash"
                              ? "Cash"
                              : m === "GiftCard"
                                ? "Gift Card"
                                : "Card",
                          cardType:
                            m === "Cash" || m === "GiftCard"
                              ? ""
                              : prev.cardType,
                          ...(m !== "GiftCard" ? { giftUseAmount: 0 } : {}),
                        }))
                      }
                      onSwitchRemainder={(method) => {
                        const pm = bySeatEffectiveRow.paymentMethod || "Card";
                        const dueRaw = round2(
                          parseFloat(bySeatEffectiveRow.amount) || 0,
                        );
                        const giftUse = round2(
                          Math.min(
                            Math.max(
                              0,
                              Number(bySeatEffectiveRow.giftUseAmount) || 0,
                            ),
                            dueRaw,
                          ),
                        );
                        const due = round2(Math.max(0, dueRaw - giftUse));
                        const seatLockedArr = Array.isArray(
                          bySeatEffectiveRow.lockedCards,
                        )
                          ? bySeatEffectiveRow.lockedCards.filter(
                              (c) => (Number(c?.amount) || 0) > 0,
                            )
                          : [];
                        const seatLockedCardSum = round2(
                          seatLockedArr.reduce(
                            (s, c) => s + (Number(c.amount) || 0),
                            0,
                          ),
                        );
                        const lockedCardR =
                          seatLockedArr.length > 0
                            ? seatLockedCardSum
                            : round2(
                                Math.max(
                                  0,
                                  Number(bySeatEffectiveRow.lockedCardAmount) || 0,
                                ),
                              );
                        const lockedCashR = round2(
                          Math.max(
                            0,
                            Number(bySeatEffectiveRow.lockedCashAmount) || 0,
                          ),
                        );
                        const effCard = round2(
                          Math.max(
                            0,
                            due -
                              lockedCashR -
                              (seatLockedArr.length > 0 ? lockedCardR : 0),
                          ),
                        );
                        const effCash = round2(Math.max(0, due - lockedCardR));
                        const parsedCard =
                          bySeatEffectiveRow.cardAmountTendered === "" ||
                          bySeatEffectiveRow.cardAmountTendered == null
                            ? NaN
                            : parseFloat(bySeatEffectiveRow.cardAmountTendered);
                        const parsedCash =
                          bySeatEffectiveRow.amountTendered === "" ||
                          bySeatEffectiveRow.amountTendered == null
                            ? NaN
                            : parseFloat(bySeatEffectiveRow.amountTendered);
                        const cardPay = Number.isFinite(parsedCard)
                          ? Math.max(0, parsedCard)
                          : effCard;
                        const cashPay = Number.isFinite(parsedCash)
                          ? Math.max(0, parsedCash)
                          : effCash;

                        if (pm === "Card") {
                          const rem = round2(
                            Math.max(0, effCard - Math.min(cardPay, effCard)),
                          );
                          const cardPortion = round2(
                            Math.min(cardPay, effCard),
                          );
                          if (method === "Card2") {
                            const firstType = String(
                              bySeatEffectiveRow.cardType || "",
                            ).trim();
                            if (!firstType) {
                              toast.error(
                                "Select the card type before adding another card.",
                              );
                              return;
                            }
                            const nextLocked = [
                              ...seatLockedArr,
                              { cardType: firstType, amount: cardPortion },
                            ];
                            setBySeatRow((prev) => ({
                              ...prev,
                              lockedCards: nextLocked,
                              lockedCardAmount: round2(
                                nextLocked.reduce(
                                  (s, c) => s + (Number(c.amount) || 0),
                                  0,
                                ),
                              ),
                              cardType: "",
                              cardAmountTendered: rem.toFixed(2),
                              paymentMethod: "Card",
                              method: "Card",
                            }));
                            return;
                          }
                          setBySeatRow((prev) => ({
                            ...prev,
                            lockedCardAmount: round2(
                              (seatLockedArr.length > 0 ? seatLockedCardSum : 0) +
                                cardPortion,
                            ),
                            paymentMethod: method,
                            method:
                              method === "Cash"
                                ? "Cash"
                                : method === "GiftCard"
                                  ? "Gift Card"
                                  : "Card",
                            ...(method === "Cash"
                              ? { amountTendered: rem.toFixed(2) }
                              : method === "GiftCard"
                                ? {
                                    giftUseAmount: round2(giftUse + rem),
                                    cardAmountTendered: "",
                                    amountTendered: "",
                                  }
                                : { cardAmountTendered: rem.toFixed(2) }),
                          }));
                        } else if (pm === "Cash") {
                          const rem = round2(
                            Math.max(0, effCash - Math.min(cashPay, effCash)),
                          );
                          const cashPortion = round2(
                            Math.min(cashPay, effCash),
                          );
                          setBySeatRow((prev) => ({
                            ...prev,
                            lockedCashAmount: cashPortion,
                            paymentMethod: method,
                            method:
                              method === "Cash"
                                ? "Cash"
                                : method === "GiftCard"
                                  ? "Gift Card"
                                  : "Card",
                            ...(method === "Card"
                              ? {
                                  cardAmountTendered: rem.toFixed(2),
                                  cardType: "",
                                }
                              : method === "GiftCard"
                                ? {
                                    giftUseAmount: round2(giftUse + rem),
                                    cardAmountTendered: "",
                                    amountTendered: "",
                                  }
                                : {}),
                          }));
                        } else if (pm === "GiftCard") {
                          setBySeatRow((prev) => ({
                            ...prev,
                            paymentMethod: method,
                            method:
                              method === "Cash"
                                ? "Cash"
                                : method === "GiftCard"
                                  ? "Gift Card"
                                  : "Card",
                            ...(method === "Card"
                              ? {
                                  cardAmountTendered: due.toFixed(2),
                                  cardType: "",
                                }
                              : method === "Cash"
                                ? { amountTendered: due.toFixed(2) }
                                : {}),
                          }));
                        }
                      }}
                    />
                  ) : bySeatGroups.length > 0 &&
                    bySeatGroups.every((g) => g.paid) ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center">
                      <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600" />
                      <p className="mt-2 text-sm font-black text-emerald-900">
                        All seats have been paid
                      </p>
                      <p className="mt-1 text-xs font-medium text-emerald-700">
                        No remaining balance due on this order.
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : !isSeatPayMode && billMode === "split" ? (
                <div className="space-y-4">
                  {isRemainingPayMode ? (
                    <div className="rounded-xl border border-indigo-100 bg-secondary-soft px-3.5 py-2.5">
                      <p className="text-xs font-bold text-indigo-900">
                        Each remaining seat is a payment group. Select a seat on
                        the left to set cash/card, or merge seats that pay
                        together.
                      </p>
                    </div>
                  ) : (
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface-muted p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSplitMode("custom");
                        const rows = buildDefaultCustomSplitRows(
                          defaultSplitSeatCount,
                        );
                        setPaymentSplits(rows);
                        setSelectedSplitId(rows[0].id);
                        setMergeSelectedIds([]);
                      }}
                      className={`h-10 rounded-lg text-xs font-black uppercase tracking-wide ${
                        splitMode === "custom"
                          ? "payment-tab-active border border-primary-border bg-primary-soft text-foreground shadow-sm"
                          : "text-muted-foreground"
                      }`}
                    >
                      Custom
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSplitMode("by_items");
                        const rows = buildDefaultItemSplitRows(
                          defaultSplitSeatCount,
                          activeSplitSeatNumbers,
                        );
                        setPaymentSplits(rows);
                        setSelectedSplitId(rows[0].id);
                        setMergeSelectedIds([]);
                      }}
                      className={`h-10 rounded-lg text-xs font-black uppercase tracking-wide ${
                        splitMode === "by_items"
                          ? "payment-tab-active border border-primary-border bg-primary-soft text-foreground shadow-sm"
                          : "text-muted-foreground"
                      }`}
                    >
                      By items
                    </button>
                  </div>
                  )}

                  {splitMode === "by_items" ? (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Assign food items to each seat below, then click a seat card to set their payment method (Card / Cash / Gift).
                      </p>
                      <ItemSplitPicker
                      order={totalsBaseOrder}
                      groups={paymentSplits}
                      totalDue={splitDue}
                      addLabel="Add payer"
                      activeGroupId={selectedSplitId}
                      onSelectGroup={(id) => setSelectedSplitId(id)}
                      compact
                      onChangeGroups={(nextGroups) => {
                        const groupTotals = computeItemSplitGroupTotals(
                          totalsBaseOrder,
                          nextGroups,
                          splitDue,
                        );
                        const existingById = new Map(
                          paymentSplits.map((r) => [r.id, r]),
                        );
                        const mapped = nextGroups.map((g, idx) => {
                          const prev = existingById.get(g.id);
                          const gt = groupTotals[idx] || {};
                          const amtStr = round2(gt.totalAmount || 0).toFixed(2);
                          if (prev) {
                            const amountChanged = prev.amount !== amtStr;
                            return {
                              ...prev,
                              name: g.name,
                              itemRefs: g.itemRefs || [],
                              amount: amtStr,
                              ...(amountChanged
                                ? {
                                    cardAmountTendered: "",
                                    amountTendered: "",
                                  }
                                : {}),
                            };
                          }
                          return emptySplitRow({
                            id: g.id,
                            name: g.name,
                            itemRefs: g.itemRefs || [],
                            amount: amtStr,
                          });
                        });
                        setPaymentSplits(mapped);
                        if (
                          !selectedSplitId ||
                          !mapped.some((m) => m.id === selectedSplitId)
                        ) {
                          setSelectedSplitId(mapped[0]?.id || null);
                        }
                      }}
                    />
                    </div>
                  ) : splitMode === "by_seat" ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold text-muted-foreground">
                        Check boxes to merge seats. Click a card body to edit
                        that group&apos;s payment.
                      </p>
                      <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={mergeSelectedGroups}
                        disabled={mergeSelectedIds.length < 2}
                        className="h-9 px-3 rounded-lg text-xs font-bold border-border shadow-none"
                      >
                        <Merge className="mr-1.5 h-3.5 w-3.5" />
                        Merge payment
                        {mergeSelectedIds.length >= 2
                          ? ` (${mergeSelectedIds.length})`
                          : ""}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={unmergeSelectedGroup}
                        disabled={!canUnmerge}
                        className="h-9 px-3 rounded-lg text-xs font-bold border-border shadow-none"
                      >
                        <Split className="mr-1.5 h-3.5 w-3.5" />
                        Unmerge
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          // Rebuild one group per seat: undoes merges and clears tenders
                          if (!applySeatSplitRows(splitDue)) return;
                          setSelectedSplitId(null);
                          setMergeSelectedIds([]);
                          toast.success(
                            "Seats reset — select a group to enter payment.",
                          );
                        }}
                        disabled={splitDue < 0.01 || !canSplitBySeat}
                        title="Unmerge all seats and clear payment amounts"
                        className="h-9 px-3 rounded-lg text-xs font-bold border-border shadow-none"
                      >
                        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                        Recalc seats
                      </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => splitEqually(paymentSplits.length)}
                        disabled={splitDue < 0.01}
                        className="h-9 px-3 rounded-lg text-xs font-bold border-border shadow-none"
                      >
                        Equal split
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={fillRemainingOnLast}
                        disabled={splitDue < 0.01}
                        className="h-9 px-3 rounded-lg text-xs font-bold border-border shadow-none"
                      >
                        Fill remaining
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={addSplitRow}
                        className="h-9 px-3 rounded-lg text-xs font-bold border-dashed border-border shadow-none"
                      >
                        <Plus className="mr-1.5 h-3.5 w-3.5" />
                        Add payer
                      </Button>
                    </div>
                  )}

                  {!giftCoversSplitBill && selectedSplit ? (
                    <SplitGroupEditor
                      row={selectedSplit}
                      synced={selectedSynced}
                      splitMode={splitMode}
                      remainingForRow={round2(
                        Math.max(
                          0,
                          splitDue -
                            (splitAllocated -
                              (parseFloat(selectedSplit.amount) || 0)),
                        ),
                      )}
                      includeServiceCharge={includeServiceCharge}
                      giftCardCode={giftCardCode}
                      setGiftCardCode={setGiftCardCode}
                      giftCardBalance={giftCardBalance}
                      isVerifyingGiftCard={isVerifyingGiftCard}
                      giftCardError={giftCardError}
                      onVerifyGift={verifyGiftCard}
                      onRemoveGift={handleRemoveGiftCard}
                      onUpdate={(patch) =>
                        updateSplitRow(selectedSplit.id, patch)
                      }
                      onSelectMethod={(m) =>
                        selectSplitPaymentMethod(selectedSplit.id, m)
                      }
                      onSwitchRemainder={(method, locks) => {
                        const pm = selectedSplit.paymentMethod || "Card";
                        const dueRaw = round2(
                          parseFloat(selectedSplit.amount) || 0,
                        );
                        const giftUse = round2(
                          Math.min(
                            Math.max(
                              0,
                              Number(selectedSplit.giftUseAmount) || 0,
                            ),
                            dueRaw,
                          ),
                        );
                        const due = round2(Math.max(0, dueRaw - giftUse));
                        const rowLockedArr = Array.isArray(
                          selectedSplit.lockedCards,
                        )
                          ? selectedSplit.lockedCards.filter(
                              (c) => (Number(c?.amount) || 0) > 0,
                            )
                          : [];
                        const rowLockedCardSum = round2(
                          rowLockedArr.reduce(
                            (s, c) => s + (Number(c.amount) || 0),
                            0,
                          ),
                        );
                        const lockedCardR =
                          rowLockedArr.length > 0
                            ? rowLockedCardSum
                            : round2(
                                Math.max(
                                  0,
                                  Number(selectedSplit.lockedCardAmount) || 0,
                                ),
                              );
                        const lockedCashR = round2(
                          Math.max(
                            0,
                            Number(selectedSplit.lockedCashAmount) || 0,
                          ),
                        );
                        const effCard = round2(
                          Math.max(
                            0,
                            due -
                              lockedCashR -
                              (rowLockedArr.length > 0 ? lockedCardR : 0),
                          ),
                        );
                        const effCash = round2(
                          Math.max(0, due - lockedCardR),
                        );
                        const parsedCard =
                          selectedSplit.cardAmountTendered === "" ||
                          selectedSplit.cardAmountTendered == null
                            ? NaN
                            : parseFloat(selectedSplit.cardAmountTendered);
                        const parsedCash =
                          selectedSplit.amountTendered === "" ||
                          selectedSplit.amountTendered == null
                            ? NaN
                            : parseFloat(selectedSplit.amountTendered);
                        const cardPay = Number.isFinite(parsedCard)
                          ? Math.max(0, parsedCard)
                          : effCard;
                        const cashPay = Number.isFinite(parsedCash)
                          ? Math.max(0, parsedCash)
                          : effCash;

                        if (pm === "Card") {
                          const rem = round2(
                            Math.max(
                              0,
                              effCard - Math.min(cardPay, effCard),
                            ),
                          );
                          const cardPortion = round2(
                            Math.min(cardPay, effCard),
                          );
                          if (method === "Card2") {
                            const firstType = String(
                              selectedSplit.cardType || "",
                            ).trim();
                            if (!firstType) {
                              toast.error(
                                "Select the card type before adding another card.",
                              );
                              return;
                            }
                            const prevLocked = Array.isArray(
                              selectedSplit.lockedCards,
                            )
                              ? selectedSplit.lockedCards
                              : [];
                            const nextLocked = [
                              ...prevLocked,
                              { cardType: firstType, amount: cardPortion },
                            ];
                            updateSplitRow(selectedSplit.id, {
                              lockedCards: nextLocked,
                              lockedCardAmount: round2(
                                nextLocked.reduce(
                                  (s, c) => s + (Number(c.amount) || 0),
                                  0,
                                ),
                              ),
                              cardType: "",
                              cardAmountTendered: rem.toFixed(2),
                              paymentMethod: "Card",
                              method: "Card",
                            });
                            return;
                          }
                          if (method === "Cash") {
                            updateSplitRow(selectedSplit.id, {
                              amountTendered: rem.toFixed(2),
                            });
                          } else if (method === "GiftCard") {
                            updateSplitRow(selectedSplit.id, {
                              giftUseAmount: round2(giftUse + rem),
                              cardAmountTendered: "",
                              amountTendered: "",
                            });
                          }
                          switchSplitForRemainder(selectedSplit.id, method, {
                            lockCard: cardPortion,
                            lockGift: giftUse,
                          });
                        } else if (pm === "Cash") {
                          const rem = round2(
                            Math.max(
                              0,
                              effCash - Math.min(cashPay, effCash),
                            ),
                          );
                          const cashPortion = round2(
                            Math.min(cashPay, effCash),
                          );
                          if (method === "Card") {
                            updateSplitRow(selectedSplit.id, {
                              cardAmountTendered: rem.toFixed(2),
                              cardType: "",
                            });
                          } else if (method === "GiftCard") {
                            updateSplitRow(selectedSplit.id, {
                              giftUseAmount: round2(giftUse + rem),
                              cardAmountTendered: "",
                              amountTendered: "",
                            });
                          }
                          switchSplitForRemainder(selectedSplit.id, method, {
                            lockCash: cashPortion,
                            lockGift: giftUse,
                          });
                        } else if (pm === "GiftCard") {
                          const rem = due;
                          if (method === "Card") {
                            updateSplitRow(selectedSplit.id, {
                              cardAmountTendered: rem.toFixed(2),
                              cardType: "",
                            });
                          } else if (method === "Cash") {
                            updateSplitRow(selectedSplit.id, {
                              amountTendered: rem.toFixed(2),
                            });
                          }
                          switchSplitForRemainder(selectedSplit.id, method, {
                            lockGift: giftUse,
                          });
                        }
                      }}
                      onRemove={
                        splitMode === "custom" && paymentSplits.length > 1
                          ? () => removeSplitRow(selectedSplit.id)
                          : null
                      }
                    />
                  ) : !giftCoversSplitBill ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center">
                      <Users className="mx-auto h-7 w-7 text-indigo-400" />
                      <p className="mt-2 text-sm font-bold text-foreground">
                        Select a payment group on the left
                      </p>
                      <p className="mt-1 text-xs font-medium text-muted-foreground">
                        Click a seat card to configure Card / Cash / Gift for
                        that group only.
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : (
                <FullPayOptions
                  paymentMethod={paymentMethod}
                  selectPaymentMethod={selectPaymentMethod}
                  giftCardCode={giftCardCode}
                  setGiftCardCode={setGiftCardCode}
                  giftCardBalance={giftCardBalance}
                  isVerifyingGiftCard={isVerifyingGiftCard}
                  giftCardError={giftCardError}
                  verifyGiftCard={verifyGiftCard}
                  handleRemoveGiftCard={handleRemoveGiftCard}
                  giftCardUseAmount={giftCardUseAmount}
                  updateGiftCardUseAmount={updateGiftCardUseAmount}
                  giftCardUsedPreview={giftCardUsedPreview}
                  afterLocks={afterLocks}
                  remainingAfterGift={remainingAfterGift}
                  total={total}
                  selectedCardType={selectedCardType}
                  setSelectedCardType={setSelectedCardType}
                  lockedCards={lockedCards}
                  onUndoLockedCard={(removeIdx) => {
                    setLockedCards((prev) =>
                      prev.filter((_, idx) => idx !== removeIdx),
                    );
                    setCardAmountTendered("");
                  }}
                  cardAmountTendered={cardAmountTendered}
                  setCardAmountTendered={setCardAmountTendered}
                  amountTendered={amountTendered}
                  setAmountTendered={setAmountTendered}
                  effectiveCardDue={effectiveCardDue}
                  effectiveCashDue={effectiveCashDue}
                  cardOverpay={cardOverpay}
                  cashOverpay={cashOverpay}
                  cashSplitAmount={cashSplitAmount}
                  cardSplitFromCash={cardSplitFromCash}
                  cardPayAmount={cardPayAmount}
                  cashPayAmount={cashPayAmount}
                  includeServiceCharge={includeServiceCharge}
                  switchForRemainder={switchForRemainder}
                  setPaymentMethod={setPaymentMethod}
                  canOfferServiceCharge={canOfferServiceCharge}
                  computedServiceCharge={displayServiceCharge}
                  serviceTax={serviceTax}
                  setIncludeServiceCharge={setIncludeServiceCharge}
                  isSeatPayMode={isSeatPayMode}
                  isStaffOrder={isStaffOrder}
                  appliedDiscount={appliedDiscount}
                  discountAmount={discountAmount}
                  dayDiscountTotal={Number(order?.dayDiscountTotal || 0)}
                  modalDiscountPct={modalDiscountPct}
                  staffDiscountEmployee={staffDiscountEmployee}
                  availableDiscounts={availableDiscounts}
                  discountCode={discountCode}
                  setDiscountCode={setDiscountCode}
                  handleApplyDiscount={handleApplyDiscount}
                  handleRemoveDiscount={handleRemoveDiscount}
                />
              )}
            </div>
          </main>

          {/* RIGHT — Live CustomerReceipt */}
          <aside className="flex w-full shrink-0 flex-col border-t border-border bg-surface-muted lg:min-h-0 lg:w-[320px] lg:overflow-hidden lg:border-l lg:border-t-0 xl:w-[380px]">
            <div className="shrink-0 border-b border-border bg-surface px-4 py-3">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
                Live bill
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">
                {showRemainingSeatAccordions
                  ? selectedSplit
                    ? `Preview · paying ${
                        seatsLabelForRow(selectedSplit) ||
                        String(selectedSplit.name || "").trim() ||
                        "selected group"
                      }`
                    : "Per-seat receipt preview — select a group to edit"
                  : isSeatPayMode
                    ? `${seatPayLabel} receipt`
                    : isBySeatSelected
                      ? `${selectedBySeatGroup.label} receipt`
                      : showSeatFilteredReceipt
                        ? seatsLabelForRow(selectedSplit) || "Selected seats"
                        : "Customer receipt preview"}
              </p>
            </div>
            <div className="space-y-3 p-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-[calc(6.25rem+env(safe-area-inset-bottom))] custom-scrollbar">
              <div className="space-y-2 rounded-xl border border-border bg-surface p-3">
                <label className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
                  <User className="h-3.5 w-3.5" />
                  Party name
                  {isSeatPayMode ||
                  isBySeatSelected ||
                  (billMode === "split" && selectedSplit) ? (
                    <span className="font-bold normal-case tracking-normal text-muted-foreground">
                      · this bill
                    </span>
                  ) : null}
                </label>
                <Input
                  placeholder="Customer name for this receipt"
                  value={
                    isBySeatSelected
                      ? String(bySeatRow.name || "")
                      : billMode === "split" && selectedSplit
                        ? String(selectedSplit.name || "")
                        : guestName
                  }
                  onChange={(e) => {
                    const next = e.target.value;
                    if (isBySeatSelected) {
                      setBySeatRow((prev) => ({ ...prev, name: next }));
                    } else if (billMode === "split" && selectedSplit) {
                      updateSplitRow(selectedSplit.id, { name: next });
                    } else {
                      setGuestName(next);
                    }
                  }}
                  disabled={
                    (billMode === "by_seat" && !selectedBySeatGroup) ||
                    (billMode === "split" && !selectedSplit)
                  }
                  className="h-10 rounded-xl border-border bg-surface text-sm font-semibold focus-visible:ring-ring disabled:bg-surface-muted disabled:text-muted-foreground"
                />
                <p className="text-[11px] font-medium text-muted-foreground">
                  {billMode === "by_seat" && !selectedBySeatGroup
                    ? "Select an unpaid seat to set its party name."
                    : billMode === "split" && !selectedSplit
                      ? "Select a seat/group on the left to set its party name."
                      : isSeatPayMode || isBySeatSelected || billMode === "split"
                        ? "Prints as Party on this seat/group receipt only."
                        : "Prints as Party on the customer receipt."}
                </p>
              </div>
              {showRemainingSeatAccordions ? (
                <div className="space-y-2">
                  {remainingReceiptBundles.map((bundle) => {
                    const open = openReceiptSeatKey === bundle.key;
                    const inPayingGroup =
                      Array.isArray(selectedSeatNumbers) &&
                      selectedSeatNumbers.some(
                        (n) => seatKey(n) === bundle.key,
                      );
                    return (
                      <div
                        key={bundle.key}
                        className={`overflow-hidden rounded-xl border bg-surface shadow-sm ${
                          open
                            ? "border-primary-border/35 ring-1 ring-primary/30"
                            : inPayingGroup
                              ? "border-primary-border/35"
                              : "border-border"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setOpenReceiptSeatKey(bundle.key);
                            if (billMode === "split") {
                              const match = paymentSplits.find((s) => {
                                const seats =
                                  Array.isArray(s.seatNumbers) &&
                                  s.seatNumbers.length
                                    ? s.seatNumbers
                                    : s.seatNumber !== undefined
                                      ? [s.seatNumber]
                                      : [];
                                return seats.some(
                                  (n) => seatKey(n) === bundle.key,
                                );
                              });
                              if (match) setSelectedSplitId(match.id);
                            }
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left ${
                            open
                              ? "bg-primary-soft"
                              : inPayingGroup
                                ? "bg-primary-soft"
                                : "bg-surface-muted hover:bg-surface-muted"
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-extrabold text-foreground">
                                {bundle.label}
                              </p>
                              {inPayingGroup ? (
                                <span className="rounded bg-primary-soft px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-foreground">
                                  Paying
                                </span>
                              ) : null}
                            </div>
                            <p className="text-[11px] font-bold text-muted-foreground">
                              Due ${bundle.due.toFixed(2)}
                            </p>
                          </div>
                          {open ? (
                            <ChevronUp className="h-4 w-4 text-foreground" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          )}
                        </button>
                        {open ? (
                          <div className="origin-top scale-[0.92] border-t border-border sm:scale-100">
                            <CustomerReceipt
                              order={bundle.previewOrder}
                              restaurantDetails={
                                restaurantDetails || {
                                  name:
                                    order.restaurantName || "TASTY BITES",
                                }
                              }
                              taxBreakdown={
                                bundle.previewOrder.taxBreakdown ||
                                order.taxBreakdown ||
                                []
                              }
                              serverName={order.processedByName}
                              guestCount={order.guestCount}
                              jobMetadata={bundle.jobMetadata}
                            />
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
                  <div className="origin-top scale-[0.92] sm:scale-100">
                    <CustomerReceipt
                      order={receiptPreviewOrder}
                      restaurantDetails={
                        restaurantDetails || {
                          name: order.restaurantName || "TASTY BITES",
                        }
                      }
                      taxBreakdown={
                        receiptPreviewOrder.taxBreakdown ||
                        order.taxBreakdown ||
                        []
                      }
                      serverName={order.processedByName}
                      guestCount={order.guestCount}
                      jobMetadata={receiptJobMetadata}
                    />
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Footer — pinned above scrollable sections on all viewports (incl. iPad Safari) */}
        <footer className="fixed inset-x-0 bottom-0 z-40 flex shrink-0 gap-3 border-t border-border bg-surface px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(0,0,0,0.06)] sm:px-5 sm:py-3.5">
          <Button
            variant="outline"
            onClick={onCancel}
            className="h-12 flex-1 rounded-xl border-border bg-destructive text-sm font-bold text-white shadow-none hover:bg-destructive-hover sm:h-14 sm:text-base lg:h-16"
          >
            Cancel
          </Button>
          <Button
            onClick={handlePayment}
            disabled={completeDisabled}
            className={`h-12 flex-[1.4] rounded-xl px-4 text-sm font-bold shadow-none transition-colors sm:h-14 sm:px-6 sm:text-base lg:h-16 ${
              completeDisabled
                ? "cursor-not-allowed border border-border bg-muted text-muted-foreground opacity-70"
                : "payment-tab-active bg-primary text-white hover:bg-primary-hover"
            }`}
          >
            {isSubmitting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : billMode === "by_seat" ? (
              selectedBySeatGroup && !selectedBySeatGroup.paid
                ? `Pay ${selectedBySeatGroup.label} ($${selectedBySeatGroup.due.toFixed(2)})`
                : "All Seats Paid"
            ) : (
              `Complete Payment ($${(
                isSeatPayMode || billMode === "full"
                  ? round2(total + autoTip + giftCardTipPreview)
                  : round2(
                      total +
                        syncedSplits.reduce(
                          (s, r) => s + (Number(r.tipAmount) || 0),
                          0,
                        ),
                    )
              ).toFixed(2)})`
            )}
          </Button>
        </footer>
      </div>

      {isGiftCardModalOpen && giftCardDetails && (
        <GiftCardConfirmModal
          giftCardDetails={giftCardDetails}
          onClose={() => setIsGiftCardModalOpen(false)}
          onApply={handleApplyGiftCard}
        />
      )}
    </>
  );
}

function HistoryLine({ label, value, tone, strong }) {
  const toneClass =
    tone === "green"
      ? "text-green-700"
      : tone === "orange"
        ? "text-foreground"
        : tone === "emerald"
          ? "text-emerald-700"
          : tone === "amber"
            ? "text-amber-700"
            : "text-foreground";
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 ${
        strong ? "bg-amber-50/80" : "bg-surface"
      }`}
    >
      <span className="text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <span className={`text-sm font-black tabular-nums ${toneClass}`}>
        {value}
      </span>
    </div>
  );
}

function SplitGroupEditor({
  row,
  synced,
  splitMode,
  remainingForRow = 0,
  includeServiceCharge,
  giftCardCode,
  setGiftCardCode,
  giftCardBalance,
  isVerifyingGiftCard,
  giftCardError,
  onVerifyGift,
  onRemoveGift,
  onUpdate,
  onSelectMethod,
  onSwitchRemainder,
  onRemove,
}) {
  const dueRaw = round2(parseFloat(row.amount) || 0);
  const giftUse = round2(
    Math.min(Math.max(0, Number(row.giftUseAmount) || 0), dueRaw),
  );
  const due = round2(Math.max(0, dueRaw - giftUse));
  const rowLockedCards = Array.isArray(row.lockedCards)
    ? row.lockedCards.filter((c) => (Number(c?.amount) || 0) > 0)
    : [];
  const lockedCard =
    rowLockedCards.length > 0
      ? round2(
          rowLockedCards.reduce((s, c) => s + (Number(c.amount) || 0), 0),
        )
      : round2(Math.max(0, Number(row.lockedCardAmount) || 0));
  const lockedCash = round2(Math.max(0, Number(row.lockedCashAmount) || 0));
  const pm = row.paymentMethod || "Card";
  const effectiveCardDue = round2(
    Math.max(0, due - lockedCash - (rowLockedCards.length > 0 ? lockedCard : 0)),
  );
  const effectiveCashDue = round2(Math.max(0, due - lockedCard));
  const parsedCard =
    row.cardAmountTendered === "" || row.cardAmountTendered == null
      ? NaN
      : parseFloat(row.cardAmountTendered);
  const parsedCash =
    row.amountTendered === "" || row.amountTendered == null
      ? NaN
      : parseFloat(row.amountTendered);
  const cardPay = Number.isFinite(parsedCard)
    ? Math.max(0, parsedCard)
    : effectiveCardDue;
  const cashPay = Number.isFinite(parsedCash)
    ? Math.max(0, parsedCash)
    : effectiveCashDue;
  const cashSplit =
    pm === "Card" &&
    effectiveCardDue > 0 &&
    Number.isFinite(parsedCard) &&
    cardPay < effectiveCardDue
      ? round2(effectiveCardDue - Math.min(cardPay, effectiveCardDue))
      : 0;
  const cardSplit =
    pm === "Cash" &&
    effectiveCashDue > 0 &&
    Number.isFinite(parsedCash) &&
    cashPay < effectiveCashDue
      ? round2(effectiveCashDue - Math.min(cashPay, effectiveCashDue))
      : 0;
  const giftRemaining =
    pm === "GiftCard" && due > 0.009 ? due : 0;
  const cardOver =
    pm === "Card" && Number.isFinite(parsedCard) && cardPay > effectiveCardDue
      ? round2(cardPay - effectiveCardDue)
      : 0;
  const cashOver =
    pm === "Cash" &&
    Number.isFinite(parsedCash) &&
    cashPay > effectiveCashDue &&
    cardSplit === 0
      ? round2(cashPay - effectiveCashDue)
      : 0;

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-4 shadow-sm">
      <div className="rounded-lg border border-primary-border/35 bg-primary-soft px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-foreground">
              Paying now
            </p>
            <p className="mt-0.5 truncate text-base font-extrabold text-foreground">
              {String(row.name || "").trim() || "Selected group"}
            </p>
            {seatsLabelForRow(row) ? (
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                {seatsLabelForRow(row)}
              </p>
            ) : null}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              Due
            </p>
            <p className="text-lg font-black tabular-nums text-foreground">
              ${dueRaw.toFixed(2)}
            </p>
            {onRemove ? (
              <button
                type="button"
                onClick={onRemove}
                className="mt-1 ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive-soft hover:text-red-600"
                aria-label="Remove payer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {(lockedCash > 0 || giftUse > 0 || (lockedCard > 0 && rowLockedCards.length === 0)) && (
        <div className="space-y-1 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs font-semibold text-muted-foreground">
          {giftUse > 0 && (
            <div className="flex justify-between text-green-700">
              <span>Gift card</span>
              <span>−${giftUse.toFixed(2)}</span>
            </div>
          )}
          {lockedCard > 0 && rowLockedCards.length === 0 && (
            <div className="flex justify-between">
              <span>Locked card</span>
              <span>${lockedCard.toFixed(2)}</span>
            </div>
          )}
          {lockedCash > 0 && (
            <div className="flex justify-between">
              <span>Locked cash</span>
              <span>${lockedCash.toFixed(2)}</span>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        {[
          { key: "Card", label: "Card", Icon: CreditCard },
          { key: "Cash", label: "Cash", Icon: Banknote },
          { key: "GiftCard", label: "Gift Card", Icon: Gift },
        ].map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => onSelectMethod(key)}
            className={`flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-xl border-2 transition-all ${
              pm === key
                ? "payment-tab-active border-primary-border bg-primary-soft text-foreground"
                : "border-border bg-surface text-muted-foreground hover:border-border"
            }`}
          >
            <Icon className="h-5 w-5" />
            <span className="text-[10px] font-black uppercase tracking-wide">
              {label}
            </span>
          </button>
        ))}
      </div>

      {pm === "Card" && (
        <div className="space-y-3">
          {rowLockedCards.length > 0 ? (
            <LockedCardBanners
              cards={rowLockedCards}
              remaining={effectiveCardDue}
              onUndoAt={(removeIdx) => {
                const nextLocked = rowLockedCards.filter(
                  (_, idx) => idx !== removeIdx,
                );
                onUpdate({
                  lockedCards: nextLocked,
                  lockedCardAmount: round2(
                    nextLocked.reduce((s, c) => s + (Number(c.amount) || 0), 0),
                  ),
                  cardAmountTendered: "",
                });
              }}
            />
          ) : null}
          <CardTypePicker
            selectedCardType={row.cardType || ""}
            setSelectedCardType={(v) => onUpdate({ cardType: v })}
            label={
              rowLockedCards.length > 0
                ? `Select Card ${rowLockedCards.length + 1} Type`
                : "Select Card Type"
            }
          />
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {rowLockedCards.length > 0
                ? `Amount on Card ${rowLockedCards.length + 1}`
                : "Amount on Card"}
            </label>
            <SplitDollarCentsInput
              value={row.cardAmountTendered}
              onChange={(val) => {
                const syncCustomAmount =
                  splitMode === "custom" &&
                  lockedCard === 0 &&
                  lockedCash === 0 &&
                  giftUse === 0 &&
                  (String(row.amount || "") === "" ||
                    String(row.amount || "") ===
                      String(row.cardAmountTendered || ""));
                onUpdate({
                  cardAmountTendered: val,
                  ...(syncCustomAmount ? { amount: val } : {}),
                });
              }}
              onExact={() => {
                const useRem =
                  splitMode === "custom" && dueRaw === 0 && remainingForRow > 0;
                const exactVal = (
                  useRem ? remainingForRow : effectiveCardDue
                ).toFixed(2);
                onUpdate({
                  ...(useRem ? { amount: exactVal } : {}),
                  cardAmountTendered: exactVal,
                  amountTendered: "",
                });
              }}
              placeholder={(
                dueRaw === 0 && splitMode === "custom"
                  ? remainingForRow
                  : effectiveCardDue
              ).toFixed(2)}
              heightClass="h-12"
            />
            <p className="text-[11px] font-medium text-muted-foreground">
              Enter less than due to split with Cash / Gift. Enter more than
              due to add a tip.
            </p>
          </div>
          {cardOver > 0 &&
            (includeServiceCharge ? (
              <p className="text-sm font-bold text-destructive">
                {SERVICE_CHARGE_NO_TIP_MESSAGE}
              </p>
            ) : (
              <OverpayTip overpay={cardOver} method="Card" />
            ))}
          {cashSplit > 0 && (
            <PayRemainingActions
              remaining={cashSplit}
              currentMethod="Card"
              allowSecondCard
              onSwitch={(method) => onSwitchRemainder(method)}
            />
          )}
        </div>
      )}

      {pm === "Cash" && (
        <div className="space-y-3">
          {/* <div className="flex items-center justify-between rounded-xl border border-border bg-surface-muted p-3">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Amount due
            </span>
            <span className="text-xl font-black text-foreground">
              ${effectiveCashDue.toFixed(2)}
            </span>
          </div> */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Cash amount
            </label>
            <SplitDollarCentsInput
              value={row.amountTendered}
              onChange={(val) => {
                const syncCustomAmount =
                  splitMode === "custom" &&
                  lockedCard === 0 &&
                  lockedCash === 0 &&
                  giftUse === 0 &&
                  (String(row.amount || "") === "" ||
                    String(row.amount || "") ===
                      String(row.amountTendered || ""));
                onUpdate({
                  amountTendered: val,
                  ...(syncCustomAmount ? { amount: val } : {}),
                });
              }}
              onExact={() => {
                const useRem =
                  splitMode === "custom" && dueRaw === 0 && remainingForRow > 0;
                const exactVal = (
                  useRem ? remainingForRow : effectiveCashDue
                ).toFixed(2);
                onUpdate({
                  ...(useRem ? { amount: exactVal } : {}),
                  amountTendered: exactVal,
                });
              }}
              placeholder={(
                dueRaw === 0 && splitMode === "custom"
                  ? remainingForRow
                  : effectiveCashDue
              ).toFixed(2)}
              heightClass="h-12"
            />
            <p className="text-[11px] font-medium text-muted-foreground">
              Enter less than due to pay the rest with Card / Gift.
            </p>
          </div>
          {cashOver > 0 &&
            (includeServiceCharge ? (
              <p className="text-sm font-bold text-destructive">
                {SERVICE_CHARGE_NO_TIP_MESSAGE}
              </p>
            ) : (
              <OverpayTip overpay={cashOver} method="Cash" />
            ))}
          {cardSplit > 0 && (
            <PayRemainingActions
              remaining={cardSplit}
              currentMethod="Cash"
              onSwitch={(method) => onSwitchRemainder(method)}
            />
          )}
        </div>
      )}

      {pm === "GiftCard" && (
        <div className="space-y-3">
          <GiftCardField
            giftCardCode={giftCardCode}
            setGiftCardCode={setGiftCardCode}
            giftCardBalance={giftCardBalance}
            isVerifyingGiftCard={isVerifyingGiftCard}
            giftCardError={giftCardError}
            onVerify={onVerifyGift}
            onRemove={() => {
              onRemoveGift?.();
              onUpdate({ giftUseAmount: 0 });
            }}
            label="Apply Gift Card"
          />
          {giftCardBalance !== null && (
            <GiftUseEditor
              giftCardBalance={giftCardBalance}
              giftCardUseAmount={giftUse}
              total={dueRaw}
              remainingAfterGift={due}
              remainingLabel="Remaining on this group"
              includeServiceCharge={includeServiceCharge}
              onChangeUseAmount={(raw) => {
                const n = parseFloat(raw);
                const maxUse = includeServiceCharge
                  ? Math.min(giftCardBalance, dueRaw)
                  : giftCardBalance;
                onUpdate({
                  giftUseAmount: Number.isFinite(n)
                    ? round2(Math.min(Math.max(0, n), maxUse))
                    : 0,
                });
              }}
              hint={
                due > 0.009
                  ? "Pay the rest with Card or Cash below."
                  : "Gift card covers this group."
              }
            />
          )}
          {giftCardBalance !== null && due < 0.01 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
              Gift card covers this seat / group
            </div>
          ) : null}
          {giftRemaining > 0 && giftCardBalance !== null && (
            <PayRemainingActions
              remaining={giftRemaining}
              currentMethod="GiftCard"
              onSwitch={(method) => onSwitchRemainder(method)}
              hideGift
            />
          )}
        </div>
      )}

      {synced && isRowReady(row) && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
          Ready · {synced.method}
          {(Number(synced.tipAmount) || 0) > 0
            ? ` · tip $${Number(synced.tipAmount).toFixed(2)}`
            : ""}
        </div>
      )}
    </div>
  );
}

function FullPayOptions({
  paymentMethod,
  selectPaymentMethod,
  giftCardCode,
  setGiftCardCode,
  giftCardBalance,
  isVerifyingGiftCard,
  giftCardError,
  verifyGiftCard,
  handleRemoveGiftCard,
  giftCardUseAmount,
  updateGiftCardUseAmount,
  giftCardUsedPreview,
  afterLocks,
  remainingAfterGift,
  total,
  selectedCardType,
  setSelectedCardType,
  lockedCards = [],
  onUndoLockedCard,
  cardAmountTendered,
  setCardAmountTendered,
  amountTendered,
  setAmountTendered,
  effectiveCardDue,
  effectiveCashDue,
  cardOverpay,
  cashOverpay,
  cashSplitAmount,
  cardSplitFromCash,
  cardPayAmount,
  cashPayAmount,
  includeServiceCharge,
  switchForRemainder,
  setPaymentMethod,
  canOfferServiceCharge,
  computedServiceCharge,
  serviceTax,
  setIncludeServiceCharge,
  isSeatPayMode = false,
  isStaffOrder,
  appliedDiscount,
  discountAmount,
  dayDiscountTotal = 0,
  modalDiscountPct,
  staffDiscountEmployee,
  availableDiscounts,
  discountCode,
  setDiscountCode,
  handleApplyDiscount,
  handleRemoveDiscount,
}) {
  return (
    <>
      <div>
        <p className="mb-3 text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
          Payment method
        </p>
        <div className="grid grid-cols-3 gap-2.5">
          {[
            { key: "Card", label: "Card", Icon: CreditCard },
            { key: "Cash", label: "Cash", Icon: Banknote },
            { key: "GiftCard", label: "Gift Card", Icon: Gift },
          ].map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => selectPaymentMethod(key)}
              className={`flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border-2 transition-all ${
                paymentMethod === key
                  ? "payment-tab-active border-primary-border bg-primary-soft text-foreground shadow-sm ring-1 ring-primary-border"
                  : "border-border bg-surface text-muted-foreground hover:border-border"
              }`}
            >
              <Icon className="h-6 w-6" strokeWidth={2} />
              <span className="text-xs font-black uppercase tracking-wide">
                {label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {paymentMethod === "Card" && (
        <div className="space-y-4">
          <h3 className="text-sm font-black uppercase tracking-wide text-foreground">
            Card payment
          </h3>
          {giftCardBalance !== null && (
            <GiftUseEditor
              giftCardBalance={giftCardBalance}
              giftCardUseAmount={giftCardUseAmount}
              total={afterLocks}
              remainingAfterGift={remainingAfterGift}
              remainingLabel="Remaining Due (Card / Cash)"
              includeServiceCharge={includeServiceCharge}
              onChangeUseAmount={updateGiftCardUseAmount}
              hint={
                remainingAfterGift > 0
                  ? "Pay the rest with card below, or enter a partial card amount to collect the remainder in cash."
                  : undefined
              }
            />
          )}
          {(giftCardBalance === null || remainingAfterGift > 0) && (
            <>
              {lockedCards.length > 0 ? (
                <LockedCardBanners
                  cards={lockedCards}
                  remaining={effectiveCardDue}
                  onUndoAt={onUndoLockedCard}
                />
              ) : null}
              <CardTypePicker
                selectedCardType={selectedCardType}
                setSelectedCardType={setSelectedCardType}
                label={
                  lockedCards.length > 0
                    ? `Select Card ${lockedCards.length + 1} Type`
                    : "Select Card Type"
                }
              />
              {selectedCardType && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      {lockedCards.length > 0
                        ? `Amount on Card ${lockedCards.length + 1}`
                        : "Amount on Card"}
                    </label>
                    <SplitDollarCentsInput
                      value={cardAmountTendered}
                      onChange={(val) => setCardAmountTendered(val)}
                      onExact={() => {
                        setCardAmountTendered(effectiveCardDue.toFixed(2));
                        setAmountTendered("");
                      }}
                      placeholder={effectiveCardDue.toFixed(2)}
                      heightClass="h-14"
                    />
                  </div>
                  {cardOverpay > 0 &&
                    (includeServiceCharge ? (
                      <p className="text-sm font-bold text-destructive">
                        {SERVICE_CHARGE_NO_TIP_MESSAGE}
                      </p>
                    ) : (
                      <OverpayTip overpay={cardOverpay} method="Card" />
                    ))}
                  {cashSplitAmount > 0 && (
                    <PayRemainingActions
                      remaining={cashSplitAmount}
                      currentMethod="Card"
                      allowSecondCard
                      onSwitch={(method) => {
                        const cardPortion = round2(
                          Math.min(cardPayAmount, effectiveCardDue),
                        );
                        if (method === "Card2") {
                          if (!selectedCardType) {
                            toast.error(
                              "Select the card type before adding another card.",
                            );
                            return;
                          }
                          setCardAmountTendered(cashSplitAmount.toFixed(2));
                          switchForRemainder("Card2", {
                            lockCard: cardPortion,
                            lockCardType: selectedCardType,
                          });
                          setSelectedCardType("");
                          return;
                        }
                        if (method === "Cash") {
                          setAmountTendered(cashSplitAmount.toFixed(2));
                        }
                        switchForRemainder(method, { lockCard: cardPortion });
                      }}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {paymentMethod === "Cash" && (
        <div className="space-y-4">
          <h3 className="text-sm font-black uppercase tracking-wide text-foreground">
            Cash payment
          </h3>
          {giftCardBalance !== null && (
            <GiftUseEditor
              giftCardBalance={giftCardBalance}
              giftCardUseAmount={giftCardUseAmount}
              total={afterLocks}
              remainingAfterGift={remainingAfterGift}
              remainingLabel="Remaining Due"
              includeServiceCharge={includeServiceCharge}
              onChangeUseAmount={updateGiftCardUseAmount}
            />
          )}
          {(giftCardBalance === null || remainingAfterGift > 0) && (
            <>
              {/* <div className="flex items-center justify-between rounded-xl border border-border bg-surface-muted p-4">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Amount Due
                </span>
                <span className="text-2xl font-black text-foreground">
                  ${effectiveCashDue.toFixed(2)}
                </span>
              </div> */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Cash Amount
                </label>
                <SplitDollarCentsInput
                  value={amountTendered}
                  onChange={(val) => setAmountTendered(val)}
                  onExact={() =>
                    setAmountTendered(effectiveCashDue.toFixed(2))
                  }
                  placeholder={effectiveCashDue.toFixed(2)}
                  heightClass="h-14"
                />
              </div>
              {cashOverpay > 0 &&
                (includeServiceCharge ? (
                  <p className="text-sm font-bold text-destructive">
                    {SERVICE_CHARGE_NO_TIP_MESSAGE}
                  </p>
                ) : (
                  <OverpayTip overpay={cashOverpay} method="Cash" />
                ))}
              {cardSplitFromCash > 0 && (
                <PayRemainingActions
                  remaining={cardSplitFromCash}
                  currentMethod="Cash"
                  onSwitch={(method) => {
                    const cashPortion = round2(
                      Math.min(cashPayAmount, effectiveCashDue),
                    );
                    if (method === "Card") {
                      setCardAmountTendered(cardSplitFromCash.toFixed(2));
                      setSelectedCardType("");
                    }
                    switchForRemainder(method, { lockCash: cashPortion });
                  }}
                />
              )}
            </>
          )}
        </div>
      )}

      {paymentMethod === "GiftCard" && (
        <div className="space-y-4">
          <h3 className="text-sm font-black uppercase tracking-wide text-foreground">
            Gift card payment
          </h3>
          <GiftCardField
            giftCardCode={giftCardCode}
            setGiftCardCode={setGiftCardCode}
            giftCardBalance={giftCardBalance}
            isVerifyingGiftCard={isVerifyingGiftCard}
            giftCardError={giftCardError}
            onVerify={verifyGiftCard}
            onRemove={handleRemoveGiftCard}
            label="Apply Gift Card"
          />
          {giftCardBalance !== null && (
            <div className="space-y-2.5 rounded-xl border border-green-200 bg-green-50 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-bold text-green-900">
                  Available Balance
                </span>
                <span className="font-black text-green-700">
                  ${giftCardBalance.toFixed(2)}
                </span>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-green-800">
                  Amount to Use
                </label>
                <SplitDollarCentsInput
                  value={
                    Number(giftCardUseAmount) > 0
                      ? String(giftCardUseAmount)
                      : ""
                  }
                  onChange={(val) => updateGiftCardUseAmount(val)}
                  onExact={() =>
                    updateGiftCardUseAmount(
                      Math.min(giftCardBalance, afterLocks).toFixed(2),
                    )
                  }
                  placeholder={Math.min(giftCardBalance, afterLocks).toFixed(2)}
                  heightClass="h-12"
                />
                {Number(giftCardUseAmount) > afterLocks + 0.009 ? (
                  includeServiceCharge ? (
                    <p className="text-xs font-bold text-destructive">
                      Server charge already included — extra tip is not allowed.
                    </p>
                  ) : (
                    <p className="text-xs font-bold text-emerald-700">
                      Includes tip from gift card: +$
                      {(Number(giftCardUseAmount) - afterLocks).toFixed(2)}
                    </p>
                  )
                ) : null}
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="font-bold text-green-900">Amount Applied</span>
                <span className="font-black text-green-700">
                  ${giftCardUsedPreview.toFixed(2)}
                </span>
              </div>
              {remainingAfterGift > 0 ? (
                <>
                  <div className="h-px bg-green-200/80" />
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-bold text-foreground">Order Total</span>
                    <span className="font-black text-foreground">
                      ${total.toFixed(2)}
                    </span>
                  </div>
                  <PayRemainingActions
                    remaining={remainingAfterGift}
                    currentMethod="GiftCard"
                    onSwitch={(method) => {
                      if (method === "Card") {
                        setCardAmountTendered(remainingAfterGift.toFixed(2));
                        setSelectedCardType("");
                      } else if (method === "Cash") {
                        setAmountTendered(remainingAfterGift.toFixed(2));
                      }
                      setPaymentMethod(method);
                    }}
                  />
                </>
              ) : (
                <div className="flex items-center justify-between border-t border-green-200/50 pt-2 text-sm">
                  <span className="font-bold text-green-900">
                    Remaining Balance After
                  </span>
                  <span className="font-bold text-green-700">
                    $
                    {Math.max(
                      0,
                      giftCardBalance -
                        giftCardUsedPreview -
                        (!includeServiceCharge
                          ? Math.max(
                              0,
                              Math.min(
                                Math.max(0, Number(giftCardUseAmount) || 0),
                                giftCardBalance,
                              ) - afterLocks,
                            )
                          : 0),
                    ).toFixed(2)}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {canOfferServiceCharge && computedServiceCharge > 0 && (
        <label className="my-1 flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-sm">
          <Checkbox
            checked={includeServiceCharge}
            onCheckedChange={(checked) =>
              setIncludeServiceCharge(checked === true)
            }
            className="mt-0.5 h-5 w-5 border-border data-[state=checked]:border-primary-border data-[state=checked]:bg-primary"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-foreground">
              Add {serviceTax?.name || "Server Charge"}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-muted-foreground">
              {formatServiceTaxRate(serviceTax)} · $
              {computedServiceCharge.toFixed(2)}
              {isSeatPayMode ? " on this seat" : ""}
            </p>
          </div>
        </label>
      )}

      <div className="space-y-2">
        {Number(dayDiscountTotal || 0) > 0 ? (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
            <span>Day Discount (applied on items)</span>
            <span>-${Number(dayDiscountTotal).toFixed(2)}</span>
          </div>
        ) : null}
        <p className="text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
          {isStaffOrder ? "Staff discount" : "Apply discount"}
        </p>
        {isStaffOrder ? (
          appliedDiscount ? (
            <div className="rounded-xl border border-green-200 bg-green-50 p-4">
              <div className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-green-900">
                    {appliedDiscount.label || appliedDiscount.code}
                  </p>
                  <p className="text-sm font-bold text-green-700">
                    {appliedDiscount.type === "%"
                      ? `${appliedDiscount.value}% off · -$${discountAmount.toFixed(2)}`
                      : `-$${discountAmount.toFixed(2)}`}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-surface-muted p-4">
              <p className="text-sm font-semibold text-foreground">
                {staffDiscountEmployee
                  ? `No staff discount assigned to ${staffDiscountEmployee.name}`
                  : "Staff discount applies to the employee this order is for"}
              </p>
            </div>
          )
        ) : appliedDiscount ? (
          <div className="space-y-3 rounded-xl border border-green-200 bg-green-50 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-green-900">
                    {appliedDiscount.code}
                  </p>
                  <p className="text-sm font-bold text-green-700">
                    {appliedDiscount.type === "%"
                      ? `${appliedDiscount.value}% off · -$${discountAmount.toFixed(2)}`
                      : modalDiscountPct != null && modalDiscountPct > 0
                        ? `${modalDiscountPct}% off · -$${discountAmount.toFixed(2)}`
                        : `-$${discountAmount.toFixed(2)}`}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleRemoveDiscount}
                className="h-10 shrink-0 rounded-lg border-destructive/35 bg-destructive px-4 text-sm font-bold text-white shadow-none hover:bg-destructive-hover"
              >
                Remove
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <Select
              value={discountCode || undefined}
              onValueChange={(value) => setDiscountCode(value)}
            >
              <SelectTrigger className="h-12 w-full rounded-xl border-border bg-surface text-sm font-semibold focus:ring-ring">
                <SelectValue placeholder="Select a discount..." />
              </SelectTrigger>
              <SelectContent className="z-[80]">
                {availableDiscounts.length === 0 ? (
                  <SelectItem value="__none" disabled>
                    No active discounts
                  </SelectItem>
                ) : (
                  availableDiscounts.map((coupon) => (
                    <SelectItem
                      key={coupon._id || coupon.code}
                      value={coupon.code}
                    >
                      {formatDiscountOption(coupon)}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Percent className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={discountCode}
                  onChange={(e) =>
                    setDiscountCode(e.target.value.toUpperCase())
                  }
                  placeholder="Or enter discount code..."
                  className="h-12 w-full rounded-xl border border-border bg-surface pl-9 pr-4 text-sm font-semibold uppercase focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <Button
                type="button"
                onClick={handleApplyDiscount}
                disabled={!discountCode.trim()}
                className="h-12 rounded-xl bg-secondary px-5 font-bold text-white shadow-none hover:bg-secondary-hover"
              >
                Apply
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function GiftCardConfirmModal({ giftCardDetails, onClose, onApply }) {
  const historyRows = Array.isArray(giftCardDetails.history)
    ? [...giftCardDetails.history].sort(
        (a, b) => new Date(b?.usedAt || 0) - new Date(a?.usedAt || 0),
      )
    : [];
  const issuedTo = [
    giftCardDetails.recipientName,
    giftCardDetails.recipientPhone,
    giftCardDetails.recipientEmail,
  ]
    .map((v) => String(v || "").trim())
    .filter(Boolean);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-zinc-900/50 p-4 backdrop-blur-sm">
      <div className="flex h-[90dvh] max-h-[calc(100dvh-1rem)] w-full max-w-lg flex-col rounded-2xl bg-surface shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-border p-5">
          <h2 className="text-xl font-bold text-foreground">Gift Card Details</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded border border-zinc-700 bg-destructive text-white hover:bg-destructive-hover"
            aria-label="Close gift card details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="custom-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-surface-muted p-4">
            <div>
              <p className="text-xs font-bold uppercase text-muted-foreground">Code</p>
              <p className="font-mono text-foreground">{giftCardDetails.code}</p>
            </div>
            <div>
              <p className="text-xs font-bold uppercase text-muted-foreground">
                Balance
              </p>
              <p className="font-bold text-green-600">
                $
                {Number(
                  giftCardDetails.balance ?? giftCardDetails.value ?? 0,
                ).toFixed(2)}
              </p>
            </div>
            {giftCardDetails.value != null && (
              <div>
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  Initial Value
                </p>
                <p className="font-semibold text-foreground">
                  ${Number(giftCardDetails.value || 0).toFixed(2)}
                </p>
              </div>
            )}
            {giftCardDetails.validUntil && (
              <div>
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  Valid Until
                </p>
                <p className="font-semibold text-foreground">
                  {new Date(giftCardDetails.validUntil).toLocaleDateString()}
                </p>
              </div>
            )}
            {giftCardDetails.name && (
              <div className="col-span-2">
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  Card Name
                </p>
                <p className="font-semibold text-foreground">
                  {giftCardDetails.name}
                </p>
              </div>
            )}
            {issuedTo.length > 0 && (
              <div className="col-span-2">
                <p className="text-xs font-bold uppercase text-muted-foreground">
                  Issued To
                </p>
                <p className="text-sm font-semibold text-foreground">
                  {issuedTo.join(" · ")}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Order / Usage History
              </h3>
              <span className="text-[11px] font-bold text-muted-foreground">
                {historyRows.length}{" "}
                {historyRows.length === 1 ? "entry" : "entries"}
              </span>
            </div>
            {historyRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface-muted px-4 py-5 text-center text-xs font-semibold text-muted-foreground">
                No usage history yet
              </div>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border bg-surface">
                {historyRows.map((entry, idx) => (
                  <div
                    key={`${entry.orderId || "gc"}-${entry.usedAt || idx}-${idx}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-foreground truncate">
                        {entry.orderNumber
                          ? `Order #${entry.orderNumber}`
                          : entry.note || "Gift Card Used"}
                      </p>
                      <p className="text-[11px] font-medium text-muted-foreground">
                        {entry.usedAt
                          ? new Date(entry.usedAt).toLocaleString()
                          : "—"}
                        {entry.orderNumber && entry.note
                          ? ` · ${entry.note}`
                          : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="font-bold text-destructive">
                        -${Number(entry.amountUsed || 0).toFixed(2)}
                      </p>
                      {entry.balanceAfter != null && (
                        <p className="text-[11px] font-semibold text-muted-foreground">
                          Bal: ${Number(entry.balanceAfter).toFixed(2)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-3 border-t border-border p-5">
          <Button
            variant="outline"
            onClick={onClose}
            className="flex-1 font-bold border-border text-foreground shadow-none"
          >
            No, Cancel
          </Button>
          <Button
            onClick={onApply}
            className="flex-[2] bg-primary font-bold text-white shadow-none hover:bg-primary-hover"
          >
            Yes, Apply
          </Button>
        </div>
      </div>
    </div>
  );
}

function GiftCardField({
  giftCardCode,
  setGiftCardCode,
  giftCardBalance,
  isVerifyingGiftCard,
  giftCardError,
  onVerify,
  onRemove,
  label = "Apply Gift Card",
}) {
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [showResults, setShowResults] = useState(false);

  const handleSearch = async () => {
    const q = String(giftCardCode || "").trim();
    setIsSearching(true);
    setSearchError("");
    setHasSearched(true);
    setShowResults(true);
    try {
      const params = new URLSearchParams({ purpose: "search" });
      if (q) params.set("q", q);
      const res = await fetch(`/api/menu/giftcards?${params.toString()}`);
      const json = await res.json();
      if (res.ok && json.success) {
        setSearchResults(json.data?.giftcards || []);
      } else {
        setSearchResults([]);
        setSearchError(json.message || "Could not search gift cards");
      }
    } catch {
      setSearchResults([]);
      setSearchError("Failed to search gift cards");
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectCard = (card) => {
    setGiftCardCode(card.code);
    setShowResults(false);
    onVerify(card.code);
  };

  const handleClear = () => {
    setSearchResults([]);
    setHasSearched(false);
    setSearchError("");
    setShowResults(false);
    onRemove?.();
  };

  return (
    <div className="space-y-2">
      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={giftCardCode}
            onChange={(e) => {
              setGiftCardCode(e.target.value);
              if (hasSearched) setShowResults(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && giftCardBalance === null) {
                e.preventDefault();
                handleSearch();
              }
            }}
            placeholder="Search by code, name, email, or phone..."
            disabled={giftCardBalance !== null}
            className="h-12 w-full rounded-xl border border-border bg-surface pl-9 pr-4 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-ring disabled:bg-surface-muted disabled:text-muted-foreground"
          />
        </div>
        {giftCardBalance !== null ? (
          <Button
            type="button"
            onClick={handleClear}
            className="h-12 rounded-xl bg-destructive px-4 font-bold text-white shadow-none hover:bg-destructive-hover"
          >
            Remove
          </Button>
        ) : (
          <Button
            type="button"
            onClick={handleSearch}
            disabled={isSearching || isVerifyingGiftCard}
            className="h-12 gap-1.5 rounded-xl bg-secondary px-4 font-bold text-white shadow-none hover:bg-secondary-hover"
          >
            {isSearching || isVerifyingGiftCard ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Search
          </Button>
        )}
      </div>

      {giftCardBalance === null && showResults && (
        <div className="rounded-xl border border-border bg-surface shadow-sm overflow-hidden">
          <div className="flex items-center justify-between border-b border-border bg-surface-muted px-3 py-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {isSearching
                ? "Searching gift cards..."
                : `Matching Gift Cards (${searchResults.length})`}
            </span>
            <button
              type="button"
              onClick={() => setShowResults(false)}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Close gift card results"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {isSearching ? (
            <div className="flex items-center justify-center gap-2 py-5 text-xs font-medium text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-foreground" />
              Looking up active gift cards...
            </div>
          ) : searchError ? (
            <div className="px-3 py-3 text-xs font-bold text-destructive">
              {searchError}
            </div>
          ) : searchResults.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs font-medium text-muted-foreground">
              No active issued gift cards found. Try another code, name, email, or phone.
            </div>
          ) : (
            <div className="max-h-56 divide-y divide-border overflow-y-auto">
              {searchResults.map((card) => {
                const bal = Number(card.balance ?? card.value ?? 0);
                return (
                  <button
                    key={card._id || card.code}
                    type="button"
                    onClick={() => handleSelectCard(card)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-primary-soft cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-sm font-bold text-foreground">
                        {card.code}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {card.recipientName || "No recipient name"}
                        {card.name ? ` · ${card.name}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-black text-emerald-700">
                        ${bal.toFixed(2)}
                      </p>
                      <p className="text-[11px] font-semibold text-foreground">
                        Apply
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {giftCardError && (
        <p className="text-xs font-bold text-destructive">{giftCardError}</p>
      )}
    </div>
  );
}

function LockedCardBanners({ cards = [], remaining = 0, onUndoAt }) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  return (
    <div className="space-y-2">
      {cards.map((entry, idx) => {
        const cardType = String(entry?.cardType || "Card").trim();
        const cardMeta = CARD_TYPES.find(
          (c) => String(c.name).toLowerCase() === cardType.toLowerCase(),
        );
        const isLast = idx === cards.length - 1;
        return (
          <div
            key={`locked-card-${idx}-${cardType}`}
            className="overflow-hidden rounded-xl border border-border bg-blue-50/70 shadow-sm"
          >
            <div className="flex items-center justify-between gap-3 px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                      Card {idx + 1} Paid
                    </span>
                    <span className="inline-flex items-center rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-bold text-foreground">
                      {cardMeta?.image ? (
                        <img
                          src={cardMeta.image}
                          alt={cardType}
                          className="h-3.5 w-auto object-contain"
                        />
                      ) : (
                        cardType
                      )}
                    </span>
                  </div>
                  <p className="mt-0.5 text-lg font-black tabular-nums leading-tight text-foreground">
                    ${Number(entry?.amount || 0).toFixed(2)}
                  </p>
                </div>
              </div>
              {onUndoAt ? (
                <button
                  type="button"
                  onClick={() => onUndoAt(idx)}
                  className="shrink-0 rounded-lg border border-destructive/35 bg-destructive px-5 py-3 text-xs font-bold text-white transition-colors hover:bg-destructive-hover"
                >
                  Undo
                </button>
              ) : null}
            </div>
            {isLast && remaining > 0 ? (
              <div className="flex items-center justify-between border-t border-blue-200/70 bg-surface/95 px-3.5 py-2 text-xs">
                <span className="font-semibold text-muted-foreground">
                  Remaining for Card {cards.length + 1}
                </span>
                <span className="font-black tabular-nums text-foreground">
                  ${Math.max(0, Number(remaining) || 0).toFixed(2)}
                </span>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function CardTypePicker({
  selectedCardType,
  setSelectedCardType,
  label = "Select Card Type",
}) {
  return (
    <div className="space-y-2">
      <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {label}
      </label>
      <div className="grid grid-cols-3 gap-2">
        {CARD_TYPES.map((card) => (
          <button
            key={card.name}
            type="button"
            onClick={() => setSelectedCardType(card.name)}
            className={`flex min-h-[64px] flex-col items-center justify-center rounded-xl border-2 p-2 transition-all ${
              selectedCardType === card.name
                ? "payment-tab-active border-primary-border bg-primary-soft ring-1 ring-primary"
                : "border-border bg-surface hover:border-primary-border/60"
            }`}
          >
            <div className="relative mb-1 h-6 w-10">
              <Image
                src={card.image}
                alt={card.name}
                fill
                className="object-contain"
              />
            </div>
            <span className="text-center text-[10px] font-bold leading-tight text-muted-foreground">
              {card.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function OverpayTip({ overpay, method = "Cash" }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-primary-border/35 bg-primary-soft p-3">
      <span className="text-sm font-bold text-foreground">Tip ({method})</span>
      <span className="text-base font-black text-foreground">
        ${Number(overpay || 0).toFixed(2)}
      </span>
    </div>
  );
}

function GiftUseEditor({
  giftCardBalance,
  giftCardUseAmount,
  total,
  remainingAfterGift,
  remainingLabel,
  onChangeUseAmount,
  hint,
  includeServiceCharge = false,
}) {
  return (
    <div className="space-y-3 rounded-xl border border-green-200 bg-green-50 p-4">
      <div className="flex items-center justify-between text-sm">
        <span className="font-bold text-green-900">Gift Card Balance</span>
        <span className="font-black text-green-700">
          ${giftCardBalance.toFixed(2)}
        </span>
      </div>
      <div className="space-y-2">
        <label className="text-xs font-bold uppercase tracking-wider text-green-800">
          Amount to Use from Gift Card
        </label>
        <SplitDollarCentsInput
          value={
            Number(giftCardUseAmount) > 0 ? String(giftCardUseAmount) : ""
          }
          onChange={(val) => onChangeUseAmount(val)}
          onExact={() =>
            onChangeUseAmount(Math.min(giftCardBalance, total).toFixed(2))
          }
          placeholder={Math.min(giftCardBalance, total).toFixed(2)}
          heightClass="h-12"
        />
        {Number(giftCardUseAmount) > total + 0.009 ? (
          includeServiceCharge ? (
            <p className="text-xs font-bold text-destructive">
              Server charge already included — extra tip is not allowed.
            </p>
          ) : (
            <p className="text-xs font-bold text-emerald-700">
              Includes tip from gift card: +$
              {(Number(giftCardUseAmount) - total).toFixed(2)}
            </p>
          )
        ) : null}
      </div>
      <div className="flex items-center justify-between border-t border-green-200/50 pt-2 text-sm">
        <span className="font-bold text-foreground">{remainingLabel}</span>
        <span className="font-black text-foreground">
          ${remainingAfterGift.toFixed(2)}
        </span>
      </div>
      {hint && <p className="text-xs font-semibold text-muted-foreground">{hint}</p>}
    </div>
  );
}

function splitDollarCents(value) {
  const raw = String(value ?? "");
  if (!raw) return { dollars: "", cents: "" };
  const dotIdx = raw.indexOf(".");
  if (dotIdx === -1) {
    const d = raw.replace(/\D/g, "").replace(/^0+/, "");
    return { dollars: d, cents: "" };
  }
  const d = raw.slice(0, dotIdx).replace(/\D/g, "").replace(/^0+/, "");
  return {
    dollars: d,
    cents: raw.slice(dotIdx + 1).replace(/\D/g, "").slice(0, 2),
  };
}

function combineDollarCents(dollars, cents) {
  const d = String(dollars ?? "").replace(/\D/g, "").replace(/^0+/, "");
  const c = String(cents ?? "").replace(/\D/g, "").slice(0, 2);
  if (!d && !c) return "";
  if (!c) return d;
  return `${d || "0"}.${c}`;
}

function SplitDollarCentsInput({
  value,
  onChange,
  onExact,
  placeholder = "0.00",
  heightClass = "h-12",
}) {
  const dollarsRef = useRef(null);
  const centsRef = useRef(null);
  const { dollars, cents } = splitDollarCents(value);
  const ph = splitDollarCents(placeholder);

  return (
    <div className="flex items-center gap-2">
      <div className="flex flex-1 items-center gap-1.5">
        <div className="relative flex-1">
          <DollarSign className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={dollarsRef}
            type="text"
            inputMode="numeric"
            value={dollars}
            onChange={(e) => {
              const nextDollars = e.target.value
                .replace(/\D/g, "")
                .replace(/^0+/, "");
              onChange(combineDollarCents(nextDollars, cents));
            }}
            onKeyDown={(e) => {
              if (e.key === ".") {
                e.preventDefault();
                centsRef.current?.focus();
              }
            }}
            placeholder={ph.dollars || "0"}
            aria-label="Dollars"
            className={`${heightClass} w-full rounded-xl border border-border bg-surface pl-10 pr-3 text-lg font-bold focus:outline-none focus:ring-2 focus:ring-ring`}
          />
        </div>
        <span className="select-none text-2xl font-black text-foreground">.</span>
        <input
          ref={centsRef}
          type="text"
          inputMode="numeric"
          maxLength={2}
          value={cents}
          onChange={(e) => {
            const nextCents = e.target.value.replace(/\D/g, "").slice(0, 2);
            onChange(combineDollarCents(dollars, nextCents));
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !cents) {
              dollarsRef.current?.focus();
            }
          }}
          placeholder={ph.cents || "00"}
          aria-label="Cents"
          className={`${heightClass} w-50 shrink-0 rounded-xl border border-border bg-surface px-3 text-center text-lg font-bold focus:outline-none focus:ring-2 focus:ring-ring`}
        />
      </div>
      <Button
        type="button"
        onClick={onExact}
        className={`${heightClass} shrink-0 rounded-xl bg-secondary px-4 font-bold text-white shadow-none hover:bg-secondary-hover`}
      >
        Exact
      </Button>
    </div>
  );
}

function PayRemainingActions({
  remaining,
  currentMethod,
  onSwitch,
  hideGift = false,
  allowSecondCard = false,
}) {
  if (!(remaining > 0)) return null;

  const options = [
    ...(currentMethod === "Card" && allowSecondCard
      ? [{ key: "Card2", label: "Rest with Another Card", Icon: CreditCard }]
      : []),
    { key: "Card", label: "Rest with Card", Icon: CreditCard },
    { key: "Cash", label: "Rest with Cash", Icon: Banknote },
    { key: "GiftCard", label: "Rest with Gift Card", Icon: Gift },
  ].filter(
    (opt) =>
      opt.key !== currentMethod && !(hideGift && opt.key === "GiftCard"),
  );

  return (
    <div className="space-y-3 rounded-xl border border-primary-border/35 bg-primary-soft p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-foreground">
          Remaining Due
        </span>
        <span className="text-xl font-black text-foreground">
          ${remaining.toFixed(2)}
        </span>
      </div>
      <p className="text-xs font-semibold text-foreground">
        Choose how to pay the rest:
      </p>
      <div className="grid grid-cols-2 gap-2">
        {options.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => onSwitch(key)}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-primary-border/35 bg-surface px-2 text-sm font-bold text-foreground hover:border-primary-border/60 hover:bg-primary-soft"
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="text-left leading-tight">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
