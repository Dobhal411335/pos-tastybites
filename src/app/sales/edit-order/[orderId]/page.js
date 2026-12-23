"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Banknote,
  CreditCard,
  Gift,
  Loader2,
  Minus,
  Plus,
  Save,
  Search,
  ShieldAlert,
  Split,
  Trash2,
  User,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import SalesNavMenuButton from "@/components/employee/SalesNavMenuButton";
import CustomerReceipt from "@/components/receipts/CustomerReceipt";
import { useAuth } from "@/components/providers/AuthProvider";
import { getItemLineTotal } from "@/utils/productChoices";
import {
  computeOrderServiceCharge,
  isActiveServiceTax,
} from "@/lib/orders/serviceCharge";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const EDIT_ALLOWED_ROLES = new Set([
  "ADMIN",
  "SUPER ADMIN",
  "MASTER TERMINAL",
  "MANAGER",
  "MANAGER TERMINAL",
]);

const ORDER_STATUS_OPTIONS = [
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
  "PAID",
  "CANCELLED",
  "WAIVED",
];

const PAYMENT_STATUS_OPTIONS = ["UNPAID", "PARTIAL", "PAID", "REFUNDED"];

const PAYMENT_METHODS = [
  "Card",
  "Cash",
  "Cash + Card",
  "Gift Card",
  "Split",
  "Unpaid",
];

const CARD_TYPES = ["Visa", "Mastercard", "Debit"];

const TIP_METHODS = ["Card", "Cash", "Gift Card"];

function extractCardTypeFromText(raw) {
  const s = String(raw || "");
  if (/\bvisa\b/i.test(s)) return "Visa";
  if (/\bmaster\s*card\b/i.test(s)) return "Mastercard";
  if (/\bdebit\b/i.test(s)) return "Debit";
  return "";
}

function parseOrderPaymentState(loaded) {
  const rawMethod = String(loaded?.paymentMethod || "").trim();
  const parsedCardType =
    extractCardTypeFromText(loaded?.cardType) ||
    extractCardTypeFromText(rawMethod);

  const hasSplits =
    Array.isArray(loaded?.paymentSplits) && loaded.paymentSplits.length > 0;
  const cashAmt = Number(loaded?.cashAmount || 0);
  const cardAmt = Number(loaded?.cardAmount || 0);

  let method = "Unpaid";
  if (hasSplits || /^split\b/i.test(rawMethod)) {
    method = "Split";
  } else if (
    (/cash/i.test(rawMethod) && /card/i.test(rawMethod)) ||
    (cashAmt > 0 && cardAmt > 0)
  ) {
    method = "Cash + Card";
  } else if (/gift/i.test(rawMethod) && !/card(?!\s*$)|cash/i.test(rawMethod.replace(/gift\s*card/gi, ""))) {
    method = "Gift Card";
  } else if (/card/i.test(rawMethod) || cardAmt > 0) {
    method = "Card";
  } else if (/cash/i.test(rawMethod) || cashAmt > 0) {
    method = "Cash";
  } else if (String(loaded?.paymentStatus || "").toUpperCase() === "PAID") {
    method = "Card";
  }

  return { method, cardType: parsedCardType };
}

function formatStoredPaymentMethod({ paymentMethod, cardType, paymentSplits }) {
  const method = String(paymentMethod || "").trim();
  const ct = String(cardType || "").trim();

  if (method === "Split" && Array.isArray(paymentSplits) && paymentSplits.length > 0) {
    const parts = paymentSplits.map((s) =>
      s.method === "Card" && s.cardType
        ? `Card - ${s.cardType}`
        : s.method || "Card",
    );
    const uniqueParts = [...new Set(parts)];
    return `Split (${paymentSplits.length}) · ${uniqueParts.slice(0, 3).join(" + ")}`;
  }
  if (method === "Card" && ct) {
    return `Card - ${ct}`;
  }
  if (method === "Cash + Card" && ct) {
    return `Card - ${ct} + Cash`;
  }
  return method || null;
}

export function canEditOrderRole(role) {
  if (!role) return false;
  return EDIT_ALLOWED_ROLES.has(String(role).trim().toUpperCase());
}

function normalizeEditableItem(item, index = 0) {
  return {
    ...item,
    _localId:
      item.cartId ||
      item._id ||
      `item-${index}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: String(item.name || ""),
    productCode: String(item.productCode || ""),
    size: String(item.size || "Standard"),
    qty: Math.max(1, Math.round(Number(item.qty) || 1)),
    price: r2(item.price || 0),
    tax: r2(item.tax || 0),
    notes: String(item.notes || ""),
    seatNumber:
      item.seatNumber !== undefined && item.seatNumber !== null
        ? String(item.seatNumber)
        : "",
    customExtras: Array.isArray(item.customExtras) ? item.customExtras : [],
    choiceSelections: Array.isArray(item.choiceSelections)
      ? item.choiceSelections
      : [],
    customDataSelections: Array.isArray(item.customDataSelections)
      ? item.customDataSelections
      : [],
    addonChoiceSelections: Array.isArray(item.addonChoiceSelections)
      ? item.addonChoiceSelections
      : [],
    dressingSelections: Array.isArray(item.dressingSelections)
      ? item.dressingSelections
      : [],
  };
}

function normalizeSplitRow(split, index = 0) {
  return {
    _localId: `split-${index}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: String(split.name || `Payer ${index + 1}`),
    amount: String(r2(split.amount || 0)),
    method: String(split.method || "Card"),
    cardType: String(split.cardType || ""),
    tipAmount: String(r2(split.tipAmount || 0)),
    tipMethod: String(split.tipMethod || ""),
    cashAmount:
      split.cashAmount !== null && split.cashAmount !== undefined
        ? String(r2(split.cashAmount))
        : "",
    cardAmount:
      split.cardAmount !== null && split.cardAmount !== undefined
        ? String(r2(split.cardAmount))
        : "",
    seatNumber: split.seatNumber ?? null,
    seatNumbers: split.seatNumbers,
    paidAt: split.paidAt || null,
  };
}

export default function EditOrderPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const orderId = params?.orderId;
  const returnTo = searchParams?.get("returnTo") || "/sales/today";

  const hasPermission = canEditOrderRole(user?.role);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState(null);

  // Catalog & discounts for editing
  const [menuProducts, setMenuProducts] = useState([]);
  const [menuOffers, setMenuOffers] = useState([]);
  const [menuSpecials, setMenuSpecials] = useState([]);
  const [globalTaxRate, setGlobalTaxRate] = useState(0);
  const [coupons, setCoupons] = useState([]);
  const [serviceTax, setServiceTax] = useState(null);

  // Order metadata
  const [partyName, setPartyName] = useState("");
  const [guestCount, setGuestCount] = useState("");
  const [tableNo, setTableNo] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [specialNote, setSpecialNote] = useState("");
  const [staffOrderReason, setStaffOrderReason] = useState("");
  const [status, setStatus] = useState("PENDING");
  const [paymentStatus, setPaymentStatus] = useState("UNPAID");
  const [editReason, setEditReason] = useState("");

  // Items
  const [items, setItems] = useState([]);
  const [menuSearch, setMenuSearch] = useState("");
  const [showCustomItemForm, setShowCustomItemForm] = useState(false);
  const [customItemName, setCustomItemName] = useState("");
  const [customItemPrice, setCustomItemPrice] = useState("");
  const [customItemQty, setCustomItemQty] = useState("1");

  // Pricing & discounts
  const [discountCode, setDiscountCode] = useState("");
  const [discountPercent, setDiscountPercent] = useState("");
  const [discountTotal, setDiscountTotal] = useState("0");
  const [serviceChargeTotal, setServiceChargeTotal] = useState("0");
  const [serviceChargeName, setServiceChargeName] = useState("");
  const [useManualTax, setUseManualTax] = useState(false);
  const [manualTaxTotal, setManualTaxTotal] = useState("0");

  // Payment
  const [paymentMethod, setPaymentMethod] = useState("Card");
  const [cardType, setCardType] = useState("");
  const [cashAmount, setCashAmount] = useState("0");
  const [cardAmount, setCardAmount] = useState("0");
  const [giftcardCode, setGiftcardCode] = useState("");
  const [giftcardUsedAmount, setGiftcardUsedAmount] = useState("0");
  const [tipAmount, setTipAmount] = useState("0");
  const [tipMethod, setTipMethod] = useState("Card");
  const [paymentSplits, setPaymentSplits] = useState([]);

  const loadAll = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    setError("");
    try {
      const [orderRes, menuRes, discountRes, serviceTaxRes] = await Promise.all([
        fetch(`/api/orders/${orderId}`),
        fetch("/api/sales/menu/sync"),
        fetch("/api/orders/discount"),
        fetch("/api/tax/servicetax?active=1"),
      ]);

      const [orderJson, menuJson, discountJson, serviceTaxJson] =
        await Promise.all([
          orderRes.json(),
          menuRes.json().catch(() => ({})),
          discountRes.json().catch(() => ({})),
          serviceTaxRes.json().catch(() => ({})),
        ]);

      if (!orderRes.ok || !orderJson.success || !orderJson.data) {
        setError(orderJson.message || "Order not found");
        return;
      }

      const loaded = orderJson.data;
      setOrder(loaded);

      setPartyName(loaded.partyName || loaded.guestName || "");
      setGuestCount(
        loaded.guestCount !== null && loaded.guestCount !== undefined
          ? String(loaded.guestCount)
          : "",
      );
      setTableNo(loaded.tableNo || "");
      setContactNumber(loaded.contactNumber || "");
      setSpecialNote(loaded.specialNote || "");
      setStaffOrderReason(loaded.staffOrderReason || "");
      setStatus(String(loaded.status || "PENDING").toUpperCase());
      setPaymentStatus(
        String(loaded.paymentStatus || "UNPAID").toUpperCase(),
      );

      setItems((loaded.items || []).map((it, idx) => normalizeEditableItem(it, idx)));

      setDiscountCode(loaded.discountCode || "");
      setDiscountPercent(
        loaded.discountPercent !== null && loaded.discountPercent !== undefined
          ? String(loaded.discountPercent)
          : "",
      );
      setDiscountTotal(String(r2(loaded.discountTotal || 0)));
      setServiceChargeTotal(String(r2(loaded.serviceChargeTotal || 0)));
      setServiceChargeName(loaded.serviceChargeName || "");
      setManualTaxTotal(String(r2(loaded.taxTotal || 0)));

      const parsedPayment = parseOrderPaymentState(loaded);
      setPaymentMethod(parsedPayment.method);
      setCardType(parsedPayment.cardType);
      setCashAmount(
        loaded.cashAmount !== null && loaded.cashAmount !== undefined
          ? String(r2(loaded.cashAmount))
          : "0",
      );
      setCardAmount(
        loaded.cardAmount !== null && loaded.cardAmount !== undefined
          ? String(r2(loaded.cardAmount))
          : "0",
      );
      setGiftcardCode(loaded.giftcardCode || "");
      setGiftcardUsedAmount(String(r2(loaded.giftcardUsedAmount || 0)));
      setTipAmount(String(r2(loaded.tipAmount || 0)));
      setTipMethod(loaded.tipMethod || "Card");
      setPaymentSplits(
        Array.isArray(loaded.paymentSplits)
          ? loaded.paymentSplits.map((s, idx) => normalizeSplitRow(s, idx))
          : [],
      );

      if (menuJson?.success && menuJson?.data) {
        setMenuProducts(menuJson.data.products || []);
        setMenuOffers(menuJson.data.offers || []);
        setMenuSpecials(menuJson.data.todaySpecials || []);
        const taxes = menuJson.data.taxes || [];
        const pctSum = taxes
          .filter((t) => String(t.type || "").toLowerCase().includes("percent"))
          .reduce((sum, t) => sum + (Number(t.value) || 0), 0);
        setGlobalTaxRate(pctSum);
      }

      if (discountJson?.success && Array.isArray(discountJson.data)) {
        setCoupons(discountJson.data);
      }

      if (serviceTaxJson?.success && Array.isArray(serviceTaxJson.data)) {
        const active =
          serviceTaxJson.data.find((t) => isActiveServiceTax(t)) ||
          serviceTaxJson.data[0] ||
          null;
        setServiceTax(active);
      }
    } catch (err) {
      console.error(err);
      setError("Failed to load order details.");
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Live totals calculation
  const subTotal = useMemo(
    () => r2(items.reduce((sum, item) => sum + getItemLineTotal(item), 0)),
    [items],
  );

  const parsedDiscount = useMemo(
    () => Math.min(subTotal, Math.max(0, r2(parseFloat(discountTotal) || 0))),
    [discountTotal, subTotal],
  );

  const parsedServiceCharge = useMemo(
    () => Math.max(0, r2(parseFloat(serviceChargeTotal) || 0)),
    [serviceChargeTotal],
  );

  const estimatedTaxTotal = useMemo(() => {
    if (useManualTax) {
      return Math.max(0, r2(parseFloat(manualTaxTotal) || 0));
    }
    const origSub = r2(order?.subTotal || 0);
    const origDisc = r2(order?.discountTotal || 0);
    const origNet = Math.max(0, origSub - origDisc);
    const origTax = r2(order?.taxTotal || 0);
    const fallbackRate =
      globalTaxRate > 0
        ? globalTaxRate / 100
        : origNet > 0
          ? origTax / origNet
          : 0;
    const netSub = Math.max(0, subTotal - parsedDiscount);
    return r2(netSub * fallbackRate);
  }, [
    useManualTax,
    manualTaxTotal,
    order?.subTotal,
    order?.discountTotal,
    order?.taxTotal,
    globalTaxRate,
    subTotal,
    parsedDiscount,
  ]);

  const totalAmount = useMemo(
    () =>
      r2(
        Math.max(
          0,
          subTotal - parsedDiscount + estimatedTaxTotal + parsedServiceCharge,
        ),
      ),
    [subTotal, parsedDiscount, estimatedTaxTotal, parsedServiceCharge],
  );

  const parsedTip = useMemo(
    () => Math.max(0, r2(parseFloat(tipAmount) || 0)),
    [tipAmount],
  );

  const grandTotalWithTip = useMemo(
    () => r2(totalAmount + parsedTip),
    [totalAmount, parsedTip],
  );

  const livePreviewOrder = useMemo(() => {
    if (!order) return null;
    const normalizedItems = items.map((it) => ({
      ...it,
      qty: Math.max(1, Math.round(Number(it.qty) || 1)),
      price: Math.max(0, r2(it.price)),
      seatNumber:
        it.seatNumber === "" || it.seatNumber === null
          ? null
          : Number(it.seatNumber),
    }));
    const normalizedSplits = paymentSplits.map((s) => ({
      name: s.name?.trim() || "Payer",
      amount: Math.max(0, r2(parseFloat(s.amount) || 0)),
      method: s.method || "Card",
      cardType: s.cardType || null,
      tipAmount: Math.max(0, r2(parseFloat(s.tipAmount) || 0)),
      tipMethod: s.tipMethod || null,
      cashAmount:
        s.cashAmount === ""
          ? null
          : Math.max(0, r2(parseFloat(s.cashAmount) || 0)),
      cardAmount:
        s.cardAmount === ""
          ? null
          : Math.max(0, r2(parseFloat(s.cardAmount) || 0)),
      seatNumber: s.seatNumber ?? null,
      seatNumbers: s.seatNumbers,
    }));

    return {
      ...order,
      partyName: partyName.trim() || null,
      guestName: partyName.trim() || null,
      guestCount: guestCount === "" ? null : Number(guestCount),
      tableNo: tableNo.trim() || null,
      contactNumber: contactNumber.trim() || null,
      specialNote: specialNote.trim() || null,
      staffOrderReason: staffOrderReason.trim() || null,
      status,
      paymentStatus,
      items: normalizedItems,
      subTotal,
      discountCode: discountCode.trim() || null,
      discountPercent: discountPercent === "" ? null : Number(discountPercent),
      discountTotal: parsedDiscount,
      taxTotal: estimatedTaxTotal,
      serviceChargeTotal: parsedServiceCharge,
      serviceChargeName: serviceChargeName.trim() || null,
      totalAmount,
      paymentMethod: formatStoredPaymentMethod({
        paymentMethod,
        cardType,
        paymentSplits: normalizedSplits,
      }),
      cardType:
        paymentMethod === "Card" || paymentMethod === "Cash + Card"
          ? cardType || null
          : null,
      cashAmount:
        cashAmount === "" ? null : Math.max(0, r2(parseFloat(cashAmount) || 0)),
      cardAmount:
        cardAmount === "" ? null : Math.max(0, r2(parseFloat(cardAmount) || 0)),
      giftcardCode: giftcardCode.trim() || null,
      giftcardUsedAmount: Math.max(0, r2(parseFloat(giftcardUsedAmount) || 0)),
      tipAmount: parsedTip,
      tipMethod: parsedTip > 0 ? tipMethod || "Card" : null,
      paymentSplits: normalizedSplits,
      taxBreakdown:
        estimatedTaxTotal > 0
          ? [
              {
                name: "Tax",
                rate:
                  subTotal - parsedDiscount > 0
                    ? r2((estimatedTaxTotal / (subTotal - parsedDiscount)) * 100)
                    : 0,
                amount: estimatedTaxTotal,
              },
            ]
          : [],
    };
  }, [
    order,
    items,
    partyName,
    guestCount,
    tableNo,
    contactNumber,
    specialNote,
    staffOrderReason,
    status,
    paymentStatus,
    subTotal,
    discountCode,
    discountPercent,
    parsedDiscount,
    estimatedTaxTotal,
    parsedServiceCharge,
    serviceChargeName,
    totalAmount,
    paymentMethod,
    cardType,
    cashAmount,
    cardAmount,
    giftcardCode,
    giftcardUsedAmount,
    parsedTip,
    tipMethod,
    paymentSplits,
  ]);

  // Menu search results
  const filteredCatalog = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    if (!q) return [];
    const results = [];
    for (const [pIdx, p] of menuProducts.entries()) {
      const pid = p.id ?? p._id ?? `p-${pIdx}`;
      const name = String(p.name || "").toLowerCase();
      const code = String(p.productCode || "").toLowerCase();
      if (name.includes(q) || code.includes(q)) {
        const variants = Array.isArray(p.variants)
          ? p.variants.filter((v) => v && v.status !== false)
          : [];
        if (variants.length > 0) {
          variants.forEach((v, vIdx) => {
            results.push({
              key: `prod-${pid}-${v.size || "std"}-${vIdx}`,
              menuItemId: p.id ?? p._id ?? undefined,
              name: p.name,
              productCode: p.productCode || "",
              category: p.category?.name || "",
              size: v.size || "Standard",
              price: r2(v.price || 0),
              productType: p.productType || "KITCHEN",
              isOffer: false,
              isTodaySpecial: false,
            });
          });
        } else {
          results.push({
            key: `prod-${pid}-single`,
            menuItemId: p.id ?? p._id ?? undefined,
            name: p.name,
            productCode: p.productCode || "",
            category: p.category?.name || "",
            size: "Standard",
            price: r2(p.price || 0),
            productType: p.productType || "KITCHEN",
            isOffer: false,
            isTodaySpecial: false,
          });
        }
      }
      if (results.length >= 25) break;
    }
    for (const [sIdx, sp] of menuSpecials.entries()) {
      if (results.length >= 30) break;
      const sid = sp.id ?? sp._id ?? `s-${sIdx}`;
      if (String(sp.name || "").toLowerCase().includes(q)) {
        results.push({
          key: `sp-${sid}`,
          menuItemId: sp.id ?? sp._id ?? undefined,
          name: sp.name,
          productCode: sp.productCode || "",
          category: "Today Special",
          size: "Standard",
          price: r2(sp.price || 0),
          productType: sp.productType || "KITCHEN",
          isOffer: false,
          isTodaySpecial: true,
        });
      }
    }
    for (const [oIdx, off] of menuOffers.entries()) {
      if (results.length >= 35) break;
      const oid = off.id ?? off._id ?? `o-${oIdx}`;
      if (String(off.name || off.title || "").toLowerCase().includes(q)) {
        results.push({
          key: `off-${oid}`,
          menuItemId: off.id ?? off._id ?? undefined,
          name: off.name || off.title,
          productCode: "",
          category: "Offers",
          size: "Standard",
          price: r2(off.price || 0),
          productType: "KITCHEN",
          isOffer: true,
          isTodaySpecial: false,
        });
      }
    }
    return results;
  }, [menuSearch, menuProducts, menuSpecials, menuOffers]);

  const handleAddCatalogItem = (entry) => {
    setItems((prev) => [
      ...prev,
      normalizeEditableItem(
        {
          menuItemId: entry.menuItemId,
          name: entry.name,
          productCode: entry.productCode,
          category: entry.category,
          size: entry.size,
          qty: 1,
          price: entry.price,
          productType: entry.productType,
          isOffer: entry.isOffer,
          isTodaySpecial: entry.isTodaySpecial,
        },
        prev.length,
      ),
    ]);
    setMenuSearch("");
  };

  const handleAddCustomItem = () => {
    const name = customItemName.trim();
    const price = r2(parseFloat(customItemPrice) || 0);
    const qty = Math.max(1, Math.round(Number(customItemQty) || 1));
    if (!name) {
      toast.error("Enter an item name");
      return;
    }
    setItems((prev) => [
      ...prev,
      normalizeEditableItem(
        {
          name,
          size: "Standard",
          qty,
          price,
          productType: "KITCHEN",
        },
        prev.length,
      ),
    ]);
    setCustomItemName("");
    setCustomItemPrice("");
    setCustomItemQty("1");
    setShowCustomItemForm(false);
  };

  const updateItemField = (localId, field, value) => {
    setItems((prev) =>
      prev.map((it) =>
        it._localId === localId ? { ...it, [field]: value } : it,
      ),
    );
  };

  const removeItem = (localId) => {
    setItems((prev) => {
      if (prev.length <= 1) {
        toast.error("Order must keep at least one item.");
        return prev;
      }
      return prev.filter((it) => it._localId !== localId);
    });
  };

  const handleApplyCoupon = (code) => {
    if (!code || code === "__NONE__") {
      setDiscountCode("");
      setDiscountPercent("");
      setDiscountTotal("0");
      return;
    }
    const found = coupons.find((c) => c.code === code);
    if (!found) return;
    setDiscountCode(found.code);
    if (found.discountType === "percent") {
      const pct = Number(found.value) || 0;
      setDiscountPercent(String(pct));
      setDiscountTotal(String(r2((subTotal * pct) / 100)));
    } else {
      const amt = Math.min(subTotal, r2(found.value || 0));
      setDiscountPercent("");
      setDiscountTotal(String(amt));
    }
  };

  const handleToggleServiceCharge = () => {
    if (parsedServiceCharge > 0) {
      setServiceChargeTotal("0");
      setServiceChargeName("");
    } else if (serviceTax) {
      const amt = computeOrderServiceCharge({
        serviceTax,
        subtotal: subTotal,
        discountAmount: parsedDiscount,
      });
      setServiceChargeTotal(String(amt));
      setServiceChargeName(serviceTax.name || "Service Charge");
    } else {
      setServiceChargeTotal("0");
      setServiceChargeName("Service Charge");
    }
  };

  const handlePaymentMethodQuickSelect = (nextMethod) => {
    setPaymentMethod(nextMethod);
    const payable = grandTotalWithTip;
    if (nextMethod === "Cash") {
      setCashAmount(String(payable));
      setCardAmount("0");
      setCardType("");
      setPaymentStatus("PAID");
      if (status !== "WAIVED" && status !== "CANCELLED") setStatus("PAID");
    } else if (nextMethod === "Card") {
      setCashAmount("0");
      setCardAmount(String(payable));
      if (!cardType) setCardType("Visa");
      setPaymentStatus("PAID");
      if (status !== "WAIVED" && status !== "CANCELLED") setStatus("PAID");
    } else if (nextMethod === "Unpaid") {
      setCashAmount("0");
      setCardAmount("0");
      setCardType("");
      setPaymentStatus("UNPAID");
      if (status === "PAID") setStatus("CONFIRMED");
    } else if (nextMethod === "Gift Card") {
      setCashAmount("0");
      setCardAmount("0");
      setCardType("");
      setGiftcardUsedAmount(String(payable));
      setPaymentStatus("PAID");
    }
  };

  const addSplitRow = () => {
    setPaymentSplits((prev) => [
      ...prev,
      normalizeSplitRow(
        {
          name: `Payer ${prev.length + 1}`,
          amount: 0,
          method: "Card",
          cardType: "Visa",
          tipAmount: 0,
          tipMethod: "Card",
        },
        prev.length,
      ),
    ]);
  };

  const syncRowCashCard = (row) => {
    const amt = Math.max(0, r2(parseFloat(row.amount) || 0));
    const tip = Math.max(0, r2(parseFloat(row.tipAmount) || 0));
    if (row.method === "Card") {
      return {
        ...row,
        cashAmount: "0",
        cardAmount: String(r2(amt + tip)),
        tipMethod: tip > 0 ? row.tipMethod || "Card" : null,
      };
    }
    if (row.method === "Cash") {
      return {
        ...row,
        cashAmount: String(r2(amt + tip)),
        cardAmount: "0",
        tipMethod: tip > 0 ? row.tipMethod || "Cash" : null,
      };
    }
    if (row.method === "Gift Card") {
      return {
        ...row,
        cashAmount: "0",
        cardAmount: "0",
      };
    }
    return row;
  };

  const applyTotalsFromSplits = (splitsList) => {
    if (!Array.isArray(splitsList) || splitsList.length === 0) return;
    let totalCash = 0;
    let totalCard = 0;
    let totalTip = 0;
    const methods = new Set();
    let firstCardType = "";

    splitsList.forEach((s) => {
      const synced = syncRowCashCard(s);
      const tip = Math.max(0, r2(parseFloat(synced.tipAmount) || 0));
      totalTip += tip;
      methods.add(synced.method);
      if (synced.cardType && !firstCardType) firstCardType = synced.cardType;
      totalCash += Math.max(0, r2(parseFloat(synced.cashAmount) || 0));
      totalCard += Math.max(0, r2(parseFloat(synced.cardAmount) || 0));
    });

    setCashAmount(String(r2(totalCash)));
    setCardAmount(String(r2(totalCard)));
    setTipAmount(String(r2(totalTip)));
    if (firstCardType) setCardType(firstCardType);
    if (splitsList.length > 1) {
      setPaymentMethod("Split");
    } else if (totalCash > 0 && totalCard > 0) {
      setPaymentMethod("Cash + Card");
    } else if (methods.size === 1) {
      setPaymentMethod([...methods][0]);
    }
  };

  const updateSplitField = (localId, field, value) => {
    const next = paymentSplits.map((row) => {
      if (row._localId !== localId) return row;
      const updated = { ...row, [field]: value };
      return field === "amount" || field === "tipAmount" || field === "method"
        ? syncRowCashCard(updated)
        : updated;
    });
    setPaymentSplits(next);
    if (
      field === "amount" ||
      field === "tipAmount" ||
      field === "method" ||
      field === "cashAmount" ||
      field === "cardAmount"
    ) {
      applyTotalsFromSplits(next);
    }
  };

  const removeSplitRow = (localId) => {
    const next = paymentSplits.filter((row) => row._localId !== localId);
    setPaymentSplits(next);
    if (next.length > 0) applyTotalsFromSplits(next);
  };

  const syncTotalsFromSplits = () => {
    if (paymentSplits.length === 0) return;
    const syncedSplits = paymentSplits.map((s) => syncRowCashCard(s));
    setPaymentSplits(syncedSplits);
    applyTotalsFromSplits(syncedSplits);
    toast.success("Synced cash, card, and tip totals from splits");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!order?._id || saving) return;
    if (items.length === 0) {
      toast.error("Order must have at least one item.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        partyName: partyName.trim() || null,
        guestName: partyName.trim() || null,
        guestCount: guestCount === "" ? null : Number(guestCount),
        tableNo: tableNo.trim() || null,
        contactNumber: contactNumber.trim() || null,
        specialNote: specialNote.trim() || null,
        staffOrderReason: staffOrderReason.trim() || null,
        status,
        paymentStatus,
        editReason: editReason.trim() || "Order edited by Admin/Manager",
        items: items.map((it) => ({
          menuItemId: it.menuItemId || undefined,
          name: it.name.trim(),
          productCode: it.productCode || "",
          category: it.category || undefined,
          size: it.size || "Standard",
          sizes: it.sizes || [],
          qty: Math.max(1, Math.round(Number(it.qty) || 1)),
          price: Math.max(0, r2(it.price)),
          originalPrice: it.originalPrice ?? null,
          dayDiscount: it.dayDiscount || undefined,
          tax: Math.max(0, r2(it.tax)),
          serviceCharge: Math.max(0, r2(it.serviceCharge)),
          options: it.options || [],
          preparationStyle: it.preparationStyle || null,
          productType: it.productType || "KITCHEN",
          isOffer: Boolean(it.isOffer),
          isTodaySpecial: Boolean(it.isTodaySpecial),
          inclusions: it.inclusions || [],
          choices: it.choices || [],
          choiceSelections: it.choiceSelections || [],
          customDataSelections: it.customDataSelections || [],
          addonChoiceSelections: it.addonChoiceSelections || [],
          dressingSelections: it.dressingSelections || [],
          drinks: it.drinks || [],
          notes: it.notes || "",
          customExtras: it.customExtras || [],
          sentQty: Number(it.sentQty) || 0,
          cartId: it.cartId || undefined,
          seatNumber:
            it.seatNumber === "" || it.seatNumber === null
              ? null
              : Number(it.seatNumber),
        })),
        discountCode: discountCode.trim() || null,
        discountPercent:
          discountPercent === "" ? null : Number(discountPercent),
        discountTotal: parsedDiscount,
        serviceChargeTotal: parsedServiceCharge,
        serviceChargeName: serviceChargeName.trim() || null,
        manualTaxTotal: useManualTax ? estimatedTaxTotal : null,
        paymentMethod: formatStoredPaymentMethod({
          paymentMethod,
          cardType,
          paymentSplits,
        }),
        cardType:
          paymentMethod === "Card" || paymentMethod === "Cash + Card"
            ? cardType || null
            : null,
        cashAmount:
          cashAmount === "" ? null : Math.max(0, r2(parseFloat(cashAmount) || 0)),
        cardAmount:
          cardAmount === "" ? null : Math.max(0, r2(parseFloat(cardAmount) || 0)),
        giftcardCode: giftcardCode.trim() || null,
        giftcardUsedAmount: Math.max(0, r2(parseFloat(giftcardUsedAmount) || 0)),
        tipAmount: parsedTip,
        tipMethod: parsedTip > 0 ? tipMethod || "Card" : null,
        paymentSplits: paymentSplits.map((s) => ({
          name: s.name.trim() || "Payer",
          amount: Math.max(0, r2(parseFloat(s.amount) || 0)),
          method: s.method || "Card",
          cardType: s.cardType || null,
          tipAmount: Math.max(0, r2(parseFloat(s.tipAmount) || 0)),
          tipMethod: s.tipMethod || null,
          cashAmount:
            s.cashAmount === "" ? null : Math.max(0, r2(parseFloat(s.cashAmount) || 0)),
          cardAmount:
            s.cardAmount === "" ? null : Math.max(0, r2(parseFloat(s.cardAmount) || 0)),
          seatNumber: s.seatNumber ?? null,
          seatNumbers: s.seatNumbers,
          paidAt: s.paidAt || new Date().toISOString(),
        })),
      };

      const res = await fetch(`/api/orders/${order._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.message || "Failed to update order");
        return;
      }

      toast.success(`Order #${order.orderNumber} updated`);
      router.push(returnTo);
    } catch (err) {
      console.error(err);
      toast.error("Network error while saving order");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-surface-muted flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="w-8 h-8 animate-spin text-foreground" />
          <span className="text-sm font-semibold">Loading order...</span>
        </div>
      </div>
    );
  }

  if (user && !hasPermission) {
    return (
      <div className="min-h-screen bg-surface-muted flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface rounded-2xl border border-border p-6 text-center space-y-4 shadow-sm">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
          <h1 className="text-xl font-bold text-foreground">
            Admin or Terminal Manager Only
          </h1>
          <p className="text-sm text-muted-foreground">
            Only Admin or Manager Terminal accounts can edit orders.
          </p>
          <Button
            onClick={() => router.push(returnTo)}
            className="w-full bg-primary hover:bg-primary-hover text-white font-bold"
          >
            Back to Sales
          </Button>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-surface-muted flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-surface rounded-2xl border border-border p-6 text-center space-y-4 shadow-sm">
          <p className="text-base font-bold text-rose-600">
            {error || "Order not found"}
          </p>
          <Button
            onClick={() => router.push(returnTo)}
            variant="outline"
            className="w-full font-bold"
          >
            Back to Sales
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-surface-muted">
      {/* Top Bar */}
      <header className="shrink-0 z-30 bg-surface border-b border-border px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 ml-10">
          {/* <SalesNavMenuButton /> */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => router.push(returnTo)}
            className="gap-1.5 font-semibold shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-black text-foreground truncate">
                Edit Order #{order.orderNumber}
              </h1>
              <Badge variant="outline" className="text-xs font-bold">
                {order.source || "POS"}
              </Badge>
            </div>
          </div>
        </div>

        <Button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="bg-primary hover:bg-primary-hover text-white font-bold gap-2 px-5 shrink-0"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          Save Changes
        </Button>
      </header>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Left Side: Scrollable Edit Form */}
        <form
          onSubmit={handleSave}
          className="flex-1 min-h-0 lg:overflow-y-auto p-4 sm:p-6 space-y-6"
        >
          <div className="max-w-4xl mx-auto space-y-6 pb-8">
          {/* Order & Customer Details */}
          <section className="bg-surface rounded-2xl border border-border p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <User className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Order & Customer Details
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Guest / Party Name
                </label>
                <Input
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder="Guest or party name"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Table No
                </label>
                <Input
                  value={tableNo}
                  onChange={(e) => setTableNo(e.target.value)}
                  placeholder="e.g. T4"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Guest Count
                </label>
                <Input
                  type="number"
                  min="1"
                  value={guestCount}
                  onChange={(e) => setGuestCount(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Contact Number
                </label>
                <Input
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  placeholder="Phone number"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Order Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full h-10 rounded-md border border-border bg-surface px-3 text-sm font-semibold text-foreground"
                >
                  {ORDER_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Payment Status
                </label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value)}
                  className="w-full h-10 rounded-md border border-border bg-surface px-3 text-sm font-semibold text-foreground"
                >
                  {PAYMENT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Special Note
                </label>
                <Input
                  value={specialNote}
                  onChange={(e) => setSpecialNote(e.target.value)}
                  placeholder="Kitchen / order note"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Edit Reason (Audit Log)
                </label>
                <Input
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g. Fixed Cash vs Card payment method"
                />
              </div>
            </div>

            {order.source === "STAFF" && (
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Staff Order Reason
                </label>
                <Input
                  value={staffOrderReason}
                  onChange={(e) => setStaffOrderReason(e.target.value)}
                  placeholder="Staff order reason"
                />
              </div>
            )}
          </section>

          {/* Order Items */}
          <section className="bg-surface rounded-2xl border border-border p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                  Order Items ({items.length})
                </h2>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowCustomItemForm((v) => !v)}
                className="text-xs font-bold gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Custom Item
              </Button>
            </div>

            {/* Search Menu to Add Item */}
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
              <Input
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Search menu by item name or code to add..."
                className="pl-9"
              />
              {filteredCatalog.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-surface border border-border rounded-xl shadow-lg divide-y divide-border">
                  {filteredCatalog.map((entry) => (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => handleAddCatalogItem(entry)}
                      className="w-full px-3 py-2.5 text-left hover:bg-primary-soft flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground truncate">
                          {entry.productCode ? `${entry.productCode} ` : ""}
                          {entry.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {entry.size} · {entry.category || "Menu"}
                        </p>
                      </div>
                      <span className="text-sm font-black text-primary shrink-0">
                        +${entry.price.toFixed(2)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {showCustomItemForm && (
              <div className="p-3 rounded-xl bg-surface-muted border border-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                    Item Name
                  </label>
                  <Input
                    value={customItemName}
                    onChange={(e) => setCustomItemName(e.target.value)}
                    placeholder="Custom item name"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                    Price ($)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={customItemPrice}
                    onChange={(e) => setCustomItemPrice(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                    Qty
                  </label>
                  <Input
                    type="number"
                    min="1"
                    value={customItemQty}
                    onChange={(e) => setCustomItemQty(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button
                    type="button"
                    onClick={handleAddCustomItem}
                    className="w-full bg-secondary hover:bg-secondary-hover text-white font-bold"
                  >
                    Add
                  </Button>
                </div>
              </div>
            )}

            {/* Item Rows */}
            <div className="space-y-3">
              {items.map((item) => {
                const lineTotal = r2(getItemLineTotal(item));
                return (
                  <div
                    key={item._localId}
                    className="rounded-xl border border-border p-3.5 space-y-3 bg-surface-muted"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <div className="sm:col-span-6">
                          <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-0.5">
                            Item Name
                          </label>
                          <Input
                            value={item.name}
                            onChange={(e) =>
                              updateItemField(item._localId, "name", e.target.value)
                            }
                            className="h-9 font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-0.5">
                            Variant / Size
                          </label>
                          <Input
                            value={item.size}
                            onChange={(e) =>
                              updateItemField(item._localId, "size", e.target.value)
                            }
                            className="h-9"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold uppercase text-muted-foreground mb-0.5">
                            Unit Price ($)
                          </label>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.price}
                            onChange={(e) =>
                              updateItemField(
                                item._localId,
                                "price",
                                parseFloat(e.target.value) || 0,
                              )
                            }
                            className="h-9 font-semibold"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(item._localId)}
                        className="p-2 text-muted-foreground hover:text-rose-600 rounded-lg hover:bg-rose-50 mt-4"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateItemField(
                              item._localId,
                              "qty",
                              Math.max(1, Number(item.qty) - 1),
                            )
                          }
                          className="h-8 w-8 p-0"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </Button>
                        <span className="w-8 text-center text-sm font-black">
                          {item.qty}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateItemField(
                              item._localId,
                              "qty",
                              Number(item.qty) + 1,
                            )
                          }
                          className="h-8 w-8 p-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </Button>

                        <Input
                          value={item.seatNumber}
                          onChange={(e) =>
                            updateItemField(
                              item._localId,
                              "seatNumber",
                              e.target.value,
                            )
                          }
                          placeholder="Seat #"
                          className="h-8 w-20 text-xs"
                        />
                        <Input
                          value={item.notes}
                          onChange={(e) =>
                            updateItemField(item._localId, "notes", e.target.value)
                          }
                          placeholder="Item note..."
                          className="h-8 w-40 sm:w-48 text-xs"
                        />
                      </div>

                      <span className="text-sm font-black text-foreground">
                        Line: ${lineTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          {/* Totals, Discount, Tax, Service Charge */}
          <section className="bg-surface rounded-2xl border border-border p-5 space-y-4 shadow-xs">
            <h2 className="text-sm font-bold uppercase tracking-wider text-foreground border-b border-border pb-3">
              Totals & Adjustments
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Discount Coupon
                </label>
                <select
                  value={discountCode || "__NONE__"}
                  onChange={(e) => handleApplyCoupon(e.target.value)}
                  className="w-full h-10 rounded-md border border-border bg-surface px-3 text-sm font-semibold"
                >
                  <option value="__NONE__">No Coupon</option>
                  {coupons.map((c) => (
                    <option key={c._id} value={c.code}>
                      {c.code} (
                      {c.discountType === "percent"
                        ? `${c.value}%`
                        : `$${Number(c.value).toFixed(2)}`}
                      )
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Discount Amount ($)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discountTotal}
                  onChange={(e) => setDiscountTotal(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Service Charge ($)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={serviceChargeTotal}
                  onChange={(e) => setServiceChargeTotal(e.target.value)}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleToggleServiceCharge}
                className="h-10 font-semibold text-xs"
              >
                {parsedServiceCharge > 0
                  ? "Remove Service Charge"
                  : "Apply Service Charge"}
              </Button>
            </div>

            <div className="pt-2 border-t border-border space-y-2 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span className="font-bold text-foreground">
                  ${subTotal.toFixed(2)}
                </span>
              </div>
              {parsedDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>
                    Discount {discountCode ? `(${discountCode})` : ""}
                  </span>
                  <span className="font-bold">
                    -${parsedDiscount.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useManualTax}
                    onChange={(e) => {
                      setUseManualTax(e.target.checked);
                      if (e.target.checked) {
                        setManualTaxTotal(String(estimatedTaxTotal));
                      }
                    }}
                  />
                  <span>Tax {useManualTax ? "(Manual)" : "(Auto)"}</span>
                </label>
                {useManualTax ? (
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={manualTaxTotal}
                    onChange={(e) => setManualTaxTotal(e.target.value)}
                    className="h-8 w-28 text-right font-bold"
                  />
                ) : (
                  <span className="font-bold text-foreground">
                    ${estimatedTaxTotal.toFixed(2)}
                  </span>
                )}
              </div>
              {parsedServiceCharge > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>{serviceChargeName || "Service Charge"}</span>
                  <span className="font-bold text-foreground">
                    ${parsedServiceCharge.toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-base font-black text-foreground pt-2 border-t border-border">
                <span>Order Total</span>
                <span>${totalAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-primary">
                <span>Grand Total (with Tip)</span>
                <span>${grandTotalWithTip.toFixed(2)}</span>
              </div>
            </div>
          </section>

          {/* Payment Details */}
          <section className="bg-surface rounded-2xl border border-border p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <CreditCard className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Payment Details
              </h2>
            </div>

            <div>
              <label className="block text-xs font-bold text-muted-foreground mb-2">
                Payment Method
              </label>
              <div className="grid grid-cols-3 gap-2">
                {PAYMENT_METHODS.map((method) => {
                  const active = paymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      onClick={() => handlePaymentMethodQuickSelect(method)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                        active
                          ? "bg-primary border-primary text-white"
                          : "bg-surface border-border text-foreground hover:bg-surface-muted"
                      }`}
                    >
                      {method}
                    </button>
                  );
                })}
              </div>
            </div>

            {(paymentMethod === "Card" || paymentMethod === "Cash + Card") && (
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-2">
                  Card Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CARD_TYPES.map((ct) => (
                    <button
                      key={ct}
                      type="button"
                      onClick={() => setCardType(ct)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                        cardType === ct
                          ? "bg-secondary border-secondary text-white"
                          : "bg-surface border-border text-foreground hover:bg-surface-muted"
                      }`}
                    >
                      {ct}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Banknote className="w-3.5 h-3.5" /> Cash Amount ($)
                  </span>
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  <span className="inline-flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5" /> Card Amount ($)
                  </span>
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cardAmount}
                  onChange={(e) => setCardAmount(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Tip Amount ($)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={tipAmount}
                  onChange={(e) => setTipAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Tip Method
                </label>
                <select
                  value={tipMethod}
                  onChange={(e) => setTipMethod(e.target.value)}
                  className="w-full h-10 rounded-md border border-border bg-surface px-3 text-sm font-semibold"
                >
                  {TIP_METHODS.map((tm) => (
                    <option key={tm} value={tm}>
                      {tm}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Gift className="w-3.5 h-3.5" /> Gift Card Code
                  </span>
                </label>
                <Input
                  value={giftcardCode}
                  onChange={(e) => setGiftcardCode(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-muted-foreground mb-1">
                  Gift Card Used ($)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={giftcardUsedAmount}
                  onChange={(e) => setGiftcardUsedAmount(e.target.value)}
                />
              </div>
            </div>

            {/* Payment Splits */}
            <div className="pt-3 border-t border-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-violet-700 inline-flex items-center gap-1.5">
                  <Split className="w-3.5 h-3.5" />
                  Payment Splits ({paymentSplits.length})
                </span>
                <div className="flex gap-2">
                  {paymentSplits.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={syncTotalsFromSplits}
                      className="text-xs font-bold h-8"
                    >
                      Sync Totals
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addSplitRow}
                    className="text-xs font-bold h-8 gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Split
                  </Button>
                </div>
              </div>

              {paymentSplits.map((split) => (
                <div
                  key={split._localId}
                  className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <Input
                      value={split.name}
                      onChange={(e) =>
                        updateSplitField(split._localId, "name", e.target.value)
                      }
                      placeholder="Payer name"
                      className="h-8 text-xs font-bold bg-surface"
                    />
                    <select
                      value={split.method}
                      onChange={(e) =>
                        updateSplitField(
                          split._localId,
                          "method",
                          e.target.value,
                        )
                      }
                      className="h-8 rounded-md border border-border bg-surface px-2 text-xs font-semibold"
                    >
                      <option value="Card">Card</option>
                      <option value="Cash">Cash</option>
                      <option value="Cash + Card">Cash + Card</option>
                      <option value="Gift Card">Gift Card</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeSplitRow(split._localId)}
                      className="p-1.5 text-muted-foreground hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-muted-foreground">
                        Amount ($)
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={split.amount}
                        onChange={(e) =>
                          updateSplitField(
                            split._localId,
                            "amount",
                            e.target.value,
                          )
                        }
                        className="h-8 text-xs bg-surface"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-muted-foreground">
                        Tip ($)
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={split.tipAmount}
                        onChange={(e) =>
                          updateSplitField(
                            split._localId,
                            "tipAmount",
                            e.target.value,
                          )
                        }
                        className="h-8 text-xs bg-surface"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-muted-foreground">
                        Card Type
                      </label>
                      <select
                        value={split.cardType}
                        onChange={(e) =>
                          updateSplitField(
                            split._localId,
                            "cardType",
                            e.target.value,
                          )
                        }
                        className="w-full h-8 rounded-md border border-border bg-surface px-2 text-xs font-semibold"
                      >
                        <option value="">None</option>
                        {CARD_TYPES.map((ct) => (
                          <option key={ct} value={ct}>
                            {ct}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
          </div>
        </form>

        {/* Right Side: Fixed Live Bill Preview */}
        <aside className="w-full lg:w-[390px] xl:w-[430px] shrink-0 border-t lg:border-t-0 lg:border-l border-border bg-surface-muted flex flex-col min-h-0">
          <div className="shrink-0 px-5 py-3.5 bg-surface border-b border-border flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-foreground">
                Live Bill Preview
              </h2>
              <p className="text-xs text-muted-foreground">
                Updates live as you edit the form
              </p>
            </div>
            <Badge
              variant="outline"
              className="text-xs font-bold uppercase"
            >
              {paymentStatus}
            </Badge>
          </div>

          <div className="flex-1 min-h-0 lg:overflow-y-auto p-4 sm:p-5 flex justify-center items-start">
            <div className="bg-surface rounded-xl shadow-md border border-border p-3 w-full max-w-[340px]">
              <CustomerReceipt
                order={livePreviewOrder}
                restaurantDetails={
                  order.restaurantDetails || {
                    name: order.restaurantName || "TASTY BITES",
                  }
                }
                taxBreakdown={livePreviewOrder?.taxBreakdown || []}
                serverName={order.processedByName}
                guestCount={
                  guestCount === "" ? order.guestCount : Number(guestCount)
                }
              />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
