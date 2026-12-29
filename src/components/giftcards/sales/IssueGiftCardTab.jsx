"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Gift,
  CreditCard,
  User,
  Mail,
  Phone,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Pencil,
  Banknote,
  Printer,
  Search,
  X,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { DatePicker } from "@/components/ui/date-picker";
import { countryCodes } from "@/utils/countryCodes";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { employeeFetch } from "@/lib/employeeFetch";
import GiftCardReceiptModal from "@/components/receipts/GiftCardReceiptModal";

const PAYMENT_CARDS = [
  { key: "Mastercard", label: "Mastercard", image: "/card/mastercard.webp" },
  { key: "Visa", label: "Visa", image: "/card/visa.png" },
  { key: "Debit", label: "Debit", image: "/card/Debit.webp" },
];

function formatPaymentMode(gc) {
  if (!gc?.paymentMethod) return "—";
  if (gc.paymentMethod === "Cash") return "Cash";
  return gc.cardType ? `Card · ${gc.cardType}` : "Card";
}

function PaymentModeSelector({ paymentMethod, cardType, onChange, compact = false }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-surface-muted p-1">
        <button
          type="button"
          onClick={() => onChange({ paymentMethod: "Cash", cardType: "" })}
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium transition-all ${
            compact ? "py-2" : "py-2.5"
          } ${
            paymentMethod === "Cash"
              ? "bg-surface text-foreground shadow-sm ring-1 ring-border"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Banknote className="h-4 w-4" />
          Cash
        </button>
        <button
          type="button"
          onClick={() => onChange({ paymentMethod: "Card", cardType: cardType || "" })}
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium transition-all ${
            compact ? "py-2" : "py-2.5"
          } ${
            paymentMethod === "Card"
              ? "bg-surface text-foreground shadow-sm ring-1 ring-border"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <CreditCard className="h-4 w-4" />
          Card
        </button>
      </div>

      {paymentMethod === "Card" && (
        <div className="grid grid-cols-3 gap-3">
          {PAYMENT_CARDS.map((card) => {
            const isSelected = cardType === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => onChange({ paymentMethod: "Card", cardType: card.key })}
                className={`relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border p-3 transition-all ${
                  isSelected
                    ? "border-secondary bg-secondary-soft ring-2 ring-secondary/25"
                    : "border-border bg-surface hover:border-secondary/40 hover:bg-surface-muted"
                }`}
              >
                {isSelected && (
                  <CheckCircle2 className="absolute right-2 top-2 h-4 w-4 text-secondary" />
                )}
                <img
                  src={card.image}
                  alt={card.label}
                  className={compact ? "h-8 w-auto object-contain" : "h-10 w-auto object-contain"}
                />
                <span
                  className={`text-xs font-semibold ${
                    isSelected ? "text-secondary" : "text-foreground"
                  }`}
                >
                  {card.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function parsePhoneParts(rawPhone) {
  const value = String(rawPhone || "").trim();
  if (!value) return { countryCode: "+1", phoneNumber: "" };
  const sortedCodes = [...countryCodes].sort((a, b) => b.code.length - a.code.length);
  for (const cc of sortedCodes) {
    if (value.startsWith(cc.code)) {
      return {
        countryCode: cc.code,
        phoneNumber: value.slice(cc.code.length).trim(),
      };
    }
  }
  return { countryCode: "+1", phoneNumber: value };
}

export default function IssueGiftCardTab() {
  const [formData, setFormData] = useState({
    code: "",
    issueDate: new Date(),
    value: "",
    recipientName: "",
    countryCode: "+1",
    phoneNumber: "",
    recipientEmail: "",
    paymentMethod: "Card",
    cardType: "",
  });

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [giftcards, setGiftcards] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [tableSearch, setTableSearch] = useState("");
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [codeLookup, setCodeLookup] = useState({ status: "idle", message: "", card: null });
  const [cardSearchQuery, setCardSearchQuery] = useState("");
  const [cardSearchResults, setCardSearchResults] = useState([]);
  const [cardSearchOpen, setCardSearchOpen] = useState(false);
  const [cardSearchLoading, setCardSearchLoading] = useState(false);
  const searchTimerRef = useRef(null);
  const searchBoxRef = useRef(null);
  const [togglingStatusId, setTogglingStatusId] = useState(null);
  const [editingCard, setEditingCard] = useState(null);
  const [editFormData, setEditFormData] = useState({
    value: "",
    recipientName: "",
    countryCode: "+1",
    phoneNumber: "",
    recipientEmail: "",
    issueDate: new Date(),
    status: "Active",
    paymentMethod: "",
    cardType: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");
  const [printingCard, setPrintingCard] = useState(null);
  const lookupTimerRef = useRef(null);

  const fetchGiftcards = useCallback(async (page = currentPage, search = tableSearch) => {
    try {
      setFetching(true);
      const params = new URLSearchParams({
        view: "flat",
        page: String(page),
        limit: "10",
      });
      const q = String(search || "").trim();
      if (q) params.set("search", q);
      const res = await employeeFetch(`/api/menu/giftcards?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setGiftcards(data.data.giftcards || []);
          setCurrentPage(data.data.pagination?.page || page);
          setTotalPages(data.data.pagination?.totalPages || 1);
          setTotalCount(data.data.pagination?.total || 0);
        }
      }
    } catch {
      toast.error("Failed to fetch issued gift cards");
    } finally {
      setFetching(false);
    }
  }, [currentPage, tableSearch]);

  useEffect(() => {
    let active = true;
    const delay = tableSearch.trim() ? 300 : 0;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        view: "flat",
        page: String(currentPage),
        limit: "10",
      });
      const q = tableSearch.trim();
      if (q) params.set("search", q);
      setFetching(true);
      employeeFetch(`/api/menu/giftcards?${params.toString()}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active) return;
          if (data?.success) {
            setGiftcards(data.data.giftcards || []);
            setCurrentPage(data.data.pagination?.page || currentPage);
            setTotalPages(data.data.pagination?.totalPages || 1);
            setTotalCount(data.data.pagination?.total || 0);
          }
        })
        .catch(() => {
          if (active) toast.error("Failed to fetch issued gift cards");
        })
        .finally(() => {
          if (active) setFetching(false);
        });
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [currentPage, tableSearch]);

  const lookupGiftCard = useCallback(async (rawCode) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      setCodeLookup({ status: "idle", message: "", card: null });
      setFormData((prev) => ({ ...prev, value: "" }));
      return;
    }

    setCodeLookup({ status: "checking", message: "Checking gift card...", card: null });
    try {
      const res = await employeeFetch(
        `/api/menu/giftcards?code=${encodeURIComponent(code)}&purpose=issue`
      );
      const data = await res.json();
      if (res.ok && data.success) {
        const card = data.data;
        setCodeLookup({
          status: "valid",
          message: card.name
            ? `Valid — ${card.name} ($${Number(card.value).toFixed(2)})`
            : `Valid — $${Number(card.value).toFixed(2)}`,
          card,
        });
        setFormData((prev) => ({ ...prev, code, value: String(card.value ?? "") }));
      } else {
        setCodeLookup({
          status: "invalid",
          message: data.message || "Invalid or unavailable gift card",
          card: null,
        });
        setFormData((prev) => ({ ...prev, value: "" }));
      }
    } catch {
      setCodeLookup({
        status: "invalid",
        message: "Could not verify gift card. Try again.",
        card: null,
      });
    }
  }, []);

  const searchUnissuedCards = useCallback(async (rawQuery) => {
    const q = String(rawQuery || "").trim();
    if (!q) {
      setCardSearchResults([]);
      setCardSearchOpen(false);
      setCardSearchLoading(false);
      return;
    }
    setCardSearchLoading(true);
    try {
      const res = await employeeFetch(
        `/api/menu/giftcards?purpose=search-issue&q=${encodeURIComponent(q)}`,
      );
      const data = await res.json();
      if (res.ok && data.success) {
        setCardSearchResults(data.data?.giftcards || []);
      } else {
        setCardSearchResults([]);
      }
    } catch {
      setCardSearchResults([]);
    } finally {
      setCardSearchLoading(false);
    }
  }, []);

  const handleCardSearchChange = (e) => {
    const val = e.target.value;
    setCardSearchQuery(val);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (!val.trim()) {
      setCardSearchResults([]);
      setCardSearchOpen(false);
      setCardSearchLoading(false);
      return;
    }
    setCardSearchOpen(true);
    searchTimerRef.current = setTimeout(() => searchUnissuedCards(val), 250);
  };

  const handleSelectSearchCard = (card) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    const code = String(card.code || "").trim().toUpperCase();
    const { countryCode, phoneNumber } = parsePhoneParts(card.recipientPhone);
    setCardSearchQuery("");
    setCardSearchOpen(false);
    setCodeLookup({
      status: "valid",
      message: card.name
        ? `Selected — ${card.name} ($${Number(card.value).toFixed(2)})`
        : `Selected — $${Number(card.value).toFixed(2)}`,
      card,
    });
    setFormData((prev) => ({
      ...prev,
      code,
      value: String(card.value ?? ""),
      recipientName: card.recipientName || prev.recipientName,
      recipientEmail: card.recipientEmail || prev.recipientEmail,
      countryCode: card.recipientPhone ? countryCode : prev.countryCode,
      phoneNumber: card.recipientPhone ? phoneNumber : prev.phoneNumber,
    }));
  };

  const handleClearSelectedCard = () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    setCardSearchQuery("");
    setCardSearchResults([]);
    setCardSearchOpen(false);
    setCodeLookup({ status: "idle", message: "", card: null });
    setFormData((prev) => ({ ...prev, code: "", value: "" }));
  };

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setCardSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current);
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "code") {
      const nextCode = value.toUpperCase();
      setFormData((prev) => ({ ...prev, code: nextCode }));
      setCodeLookup({ status: "idle", message: "", card: null });
      if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current);
      lookupTimerRef.current = setTimeout(() => lookupGiftCard(nextCode), 500);
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setSuccessMsg("");
    setErrorMsg("");

    if (codeLookup.status !== "valid") {
      setErrorMsg("Please enter a valid, unissued gift card number.");
      setLoading(false);
      return;
    }
    if (!formData.paymentMethod) {
      setErrorMsg("Please select a mode of payment (Cash or Card).");
      setLoading(false);
      return;
    }
    if (formData.paymentMethod === "Card" && !formData.cardType) {
      setErrorMsg("Please select a card type (Mastercard, Visa, or Debit).");
      setLoading(false);
      return;
    }

    try {
      const payload = {
        code: formData.code.trim().toUpperCase(),
        value: Number(formData.value),
        recipientName: formData.recipientName,
        recipientPhone: formData.phoneNumber?.trim()
          ? `${formData.countryCode} ${formData.phoneNumber.trim()}`
          : "",
        recipientEmail: formData.recipientEmail,
        issueDate: formData.issueDate
          ? format(formData.issueDate, "yyyy-MM-dd")
          : format(new Date(), "yyyy-MM-dd"),
        paymentMethod: formData.paymentMethod,
        cardType: formData.paymentMethod === "Card" ? formData.cardType : null,
      };

      const res = await employeeFetch("/api/menu/giftcards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        const emailed = data.data?.emailSent;
        setSuccessMsg(
          emailed
            ? "Gift card issued successfully! Details emailed to the recipient."
            : formData.recipientEmail
              ? "Gift card issued, but the email could not be sent."
              : "Gift card issued successfully!"
        );
        setFormData({
          code: "",
          issueDate: new Date(),
          value: "",
          recipientName: "",
          countryCode: "+1",
          phoneNumber: "",
          recipientEmail: "",
          paymentMethod: "Card",
          cardType: "",
        });
        setCodeLookup({ status: "idle", message: "", card: null });
        setCardSearchQuery("");
        setCardSearchResults([]);
        setCardSearchOpen(false);
        setCurrentPage(1);
        fetchGiftcards(1);
      } else {
        setErrorMsg(data.message || "Failed to issue gift card");
      }
    } catch {
      setErrorMsg("An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async (gc) => {
    const newStatus = (gc.status || "Active") === "Active" ? "Inactive" : "Active";
    setTogglingStatusId(gc._id);
    try {
      const res = await employeeFetch("/api/menu/giftcards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: gc._id, status: newStatus }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setGiftcards((prev) =>
          prev.map((item) => (item._id === gc._id ? { ...item, status: newStatus } : item))
        );
        toast.success(`Gift card status set to ${newStatus}`);
      } else {
        toast.error(data.message || "Failed to update status");
      }
    } catch {
      toast.error("Failed to update status");
    } finally {
      setTogglingStatusId(null);
    }
  };

  const handleOpenEdit = (gc) => {
    const { countryCode, phoneNumber } = parsePhoneParts(gc.recipientPhone);
    setEditingCard(gc);
    setEditError("");
    setEditFormData({
      value: String(gc.value ?? 0),
      recipientName: gc.recipientName || "",
      countryCode,
      phoneNumber,
      recipientEmail: gc.recipientEmail || "",
      issueDate: gc.issueDate
        ? new Date(gc.issueDate)
        : gc.createdAt
          ? new Date(gc.createdAt)
          : new Date(),
      status: gc.status || "Active",
      paymentMethod: gc.paymentMethod || "",
      cardType: gc.cardType || "",
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingCard) return;

    const trimmedName = editFormData.recipientName.trim();
    if (!trimmedName) {
      setEditError("Recipient name is required.");
      return;
    }
    const parsedValue = Number(editFormData.value);
    if (editFormData.value === "" || Number.isNaN(parsedValue) || parsedValue < 0) {
      setEditError("Amount must be 0 or greater.");
      return;
    }
    if (editFormData.paymentMethod === "Card" && !editFormData.cardType) {
      setEditError("Please select a card type (Mastercard, Visa, or Debit).");
      return;
    }

    setSavingEdit(true);
    setEditError("");
    try {
      const payload = {
        id: editingCard._id,
        value: Math.round(parsedValue * 100) / 100,
        recipientName: trimmedName,
        recipientPhone: editFormData.phoneNumber?.trim()
          ? `${editFormData.countryCode} ${editFormData.phoneNumber.trim()}`
          : "",
        recipientEmail: editFormData.recipientEmail.trim(),
        issueDate: editFormData.issueDate
          ? format(editFormData.issueDate, "yyyy-MM-dd")
          : undefined,
        status: editFormData.status,
        paymentMethod: editFormData.paymentMethod || null,
        cardType: editFormData.paymentMethod === "Card" ? editFormData.cardType : null,
      };

      const res = await employeeFetch("/api/menu/giftcards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const prevEmail = String(editingCard.recipientEmail || "").trim().toLowerCase();
        const nextEmail = editFormData.recipientEmail.trim();
        const emailChanged =
          Boolean(nextEmail) && nextEmail.toLowerCase() !== prevEmail;
        const emailSent = Boolean(data.data?.emailSent);

        setGiftcards((prev) =>
          prev.map((item) => (item._id === editingCard._id ? { ...item, ...data.data } : item))
        );
        if (emailSent) {
          toast.success("Gift card updated and email sent to recipient");
        } else if (emailChanged) {
          toast.warning("Gift card updated, but the email could not be sent");
        } else {
          toast.success("Gift card details updated successfully");
        }
        setEditingCard(null);
      } else {
        setEditError(data.message || "Failed to update gift card");
      }
    } catch {
      setEditError("An unexpected error occurred");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      {successMsg && (
        <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <p className="text-sm font-medium">{successMsg}</p>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
          <p className="text-sm font-medium">{errorMsg}</p>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-6 p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-4">
              <h3 className="border-b border-border pb-2 text-xs font-bold uppercase tracking-wider text-foreground">
                Card Details
              </h3>

              <div ref={searchBoxRef} className="relative">
                <Label className="mb-2 block">
                  Search Gift Card <span className="text-destructive">*</span>
                </Label>
                <div className="space-y-3">
                  {/* Search-only input (full width) */}
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="text"
                      value={cardSearchQuery}
                      onChange={handleCardSearchChange}
                      placeholder="Type Gift Card Name / Number"
                      autoComplete="off"
                      className="w-full border-border bg-surface pl-10 pr-8"
                    />
                    {cardSearchLoading && (
                      <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-secondary" />
                    )}

                    {cardSearchOpen && (
                      <div className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
                        {cardSearchLoading ? (
                          <div className="flex items-center justify-center gap-2 px-3 py-4 text-xs text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Searching gift cards...</span>
                          </div>
                        ) : cardSearchResults.length === 0 ? (
                          <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                            No unissued active gift cards found.
                          </p>
                        ) : (
                          cardSearchResults.map((card) => (
                            <button
                              key={card._id}
                              type="button"
                              onClick={() => handleSelectSearchCard(card)}
                              className="flex w-full items-center justify-between gap-3 border-b border-border/60 px-3 py-2.5 text-left last:border-b-0 hover:bg-surface-muted transition-colors"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-bold text-foreground">
                                  {card.code}
                                  {card.name ? (
                                    <span className="ml-2 font-medium text-muted-foreground">
                                      {card.name}
                                    </span>
                                  ) : null}
                                </p>
                                {card.recipientName ? (
                                  <p className="truncate text-xs text-muted-foreground">
                                    Recipient: {card.recipientName}
                                  </p>
                                ) : null}
                              </div>
                              <span className="shrink-0 rounded-md bg-primary-soft px-2 py-1 text-xs font-black tabular-nums text-primary">
                                ${Number(card.value ?? 0).toFixed(2)}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* Shown on a second row once a gift card is found/selected */}
                  {formData.code ? (
                    <div className="relative">
                      <Input
                        type="text"
                        readOnly
                        value={[
                          formData.code,
                          codeLookup.card?.recipientName ||
                            codeLookup.card?.name ||
                            "",
                        ]
                          .filter(Boolean)
                          .join(" — ")}
                        placeholder="Print Number"
                        aria-label="Selected gift card code and name"
                        className={`w-full border-border bg-surface-muted pr-14 font-semibold ${
                          codeLookup.status === "valid"
                            ? "border-success text-foreground"
                            : codeLookup.status === "invalid"
                              ? "border-destructive text-foreground"
                              : "text-foreground"
                        }`}
                      />
                      <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                        {codeLookup.status === "valid" && (
                          <CheckCircle2 className="h-4 w-4 text-success" />
                        )}
                        <button
                          type="button"
                          onClick={handleClearSelectedCard}
                          aria-label="Clear selected gift card"
                          className="rounded p-0.5 text-muted-foreground hover:bg-surface hover:text-foreground"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>

                {codeLookup.message && (
                  <p
                    className={`mt-1.5 text-xs font-medium ${
                      codeLookup.status === "valid"
                        ? "text-success"
                        : codeLookup.status === "invalid"
                          ? "text-destructive"
                          : "text-muted-foreground"
                    }`}
                  >
                    {codeLookup.message}
                  </p>
                )}
              </div>

              <div>
                <Label className="mb-2 block">
                  Amount <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-sm text-muted-foreground">$</span>
                  <Input
                    type="number"
                    name="value"
                    required
                    min="1"
                    step="0.01"
                    value={formData.value}
                    onChange={handleChange}
                    placeholder="0.00"
                    className="border-border bg-surface pl-8"
                  />
                </div>
              </div>

              <div>
                <Label className="mb-2 block">
                  Issue Date <span className="text-destructive">*</span>
                </Label>
                <DatePicker
                  value={formData.issueDate}
                  onChange={(date) =>
                    setFormData((prev) => ({ ...prev, issueDate: date || new Date() }))
                  }
                />
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="border-b border-border pb-2 text-xs font-bold uppercase tracking-wider text-foreground">
                Recipient Details
              </h3>

              <div>
                <Label className="mb-2 block">
                  Name / Print Card Number <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="text"
                    name="recipientName"
                    required
                    value={formData.recipientName}
                    onChange={handleChange}
                    placeholder="John Doe"
                    className="border-border bg-surface pl-10"
                  />
                </div>
              </div>

              <div>
                <Label className="mb-2 block">Phone Number</Label>
                <div className="flex gap-2">
                  <div className="w-2/5">
                    <Select
                      value={formData.countryCode}
                      onValueChange={(val) =>
                        setFormData((prev) => ({ ...prev, countryCode: val }))
                      }
                    >
                      <SelectTrigger className="w-full border-border bg-surface">
                        <SelectValue placeholder="Code" />
                      </SelectTrigger>
                      <SelectContent>
                        {countryCodes.map((cc) => (
                          <SelectItem key={`${cc.code}-${cc.country}`} value={cc.code}>
                            {cc.country} ({cc.code})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="relative w-3/5">
                    <Phone className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="tel"
                      name="phoneNumber"
                      value={formData.phoneNumber}
                      onChange={handleChange}
                      placeholder="1234567890"
                      className="border-border bg-surface pl-10"
                    />
                  </div>
                </div>
              </div>

              <div>
                <Label className="mb-2 block">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="email"
                    name="recipientEmail"
                    value={formData.recipientEmail}
                    onChange={handleChange}
                    placeholder="john@example.com"
                    className="border-border bg-surface pl-10"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <h3 className="border-b border-border pb-2 text-xs font-bold uppercase tracking-wider text-foreground">
              Mode of Payment <span className="text-destructive">*</span>
            </h3>
            <PaymentModeSelector
              paymentMethod={formData.paymentMethod}
              cardType={formData.cardType}
              onChange={({ paymentMethod, cardType }) =>
                setFormData((prev) => ({ ...prev, paymentMethod, cardType }))
              }
            />
          </div>

          <div className="flex justify-end pt-2">
            <Button
              type="submit"
              disabled={
                loading ||
                codeLookup.status !== "valid" ||
                !formData.paymentMethod ||
                (formData.paymentMethod === "Card" && !formData.cardType)
              }
              className="gap-2 bg-primary text-primary-foreground hover:bg-primary-hover"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />}
              {loading ? "Issuing..." : "Save & Issue Gift Card"}
            </Button>
          </div>
        </form>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="flex flex-col gap-3 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-bold text-foreground">Allocated Gift Cards</h3>
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by code, name, email, or phone..."
              value={tableSearch}
              onChange={(e) => {
                setTableSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full border-border bg-surface-muted pl-9"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border">
            <thead className="bg-surface-muted">
              <tr>
                <th className="w-16 px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  S.No
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Code
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Gift Card Name
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Recipient
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Amount
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Payment Mode
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Issue Date
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Status
                </th>
                <th className="px-6 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {fetching ? (
                <tr>
                  <td colSpan="9" className="px-6 py-8 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-primary" />
                    Loading records...
                  </td>
                </tr>
              ) : giftcards.length === 0 ? (
                <tr>
                  <td colSpan="9" className="px-6 py-8 text-center text-sm text-muted-foreground">
                    No gift cards have been issued yet.
                  </td>
                </tr>
              ) : (
                giftcards.map((gc, index) => {
                  const isActive = (gc.status || "Active") === "Active";
                  const isToggling = togglingStatusId === gc._id;
                  return (
                    <tr key={gc._id} className="hover:bg-surface-muted/60">
                      <td className="whitespace-nowrap px-6 py-3.5 text-sm font-medium text-muted-foreground">
                        {(currentPage - 1) * 10 + index + 1}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 font-mono text-sm font-semibold text-foreground">
                        {gc.code}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-sm font-medium text-foreground">
                        {gc.name || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5">
                        <div className="text-sm font-medium text-foreground">
                          {gc.recipientName || "—"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {gc.recipientEmail}
                          {gc.recipientEmail && gc.recipientPhone ? " • " : ""}
                          {gc.recipientPhone}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-sm font-semibold text-foreground">
                        ${Number(gc.value || 0).toFixed(2)}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-sm text-foreground">
                        {gc.paymentMethod === "Card" && gc.cardType ? (
                          <span className="inline-flex items-center gap-1.5">
                            {PAYMENT_CARDS.find((c) => c.key === gc.cardType)?.image && (
                              <img
                                src={PAYMENT_CARDS.find((c) => c.key === gc.cardType).image}
                                alt={gc.cardType}
                                className="h-4 w-auto object-contain"
                              />
                            )}
                            <span>{gc.cardType}</span>
                          </span>
                        ) : (
                          <span>{formatPaymentMode(gc)}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-sm text-muted-foreground">
                        {gc.issueDate
                          ? format(new Date(gc.issueDate), "MMM d, yyyy")
                          : format(new Date(gc.createdAt), "MMM d, yyyy")}
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5">
                        <button
                          type="button"
                          disabled={isToggling}
                          onClick={() => handleToggleStatus(gc)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                            isActive
                              ? "bg-success-soft text-success"
                              : "bg-surface-muted text-muted-foreground"
                          }`}
                        >
                          {isToggling && <Loader2 className="h-3 w-3 animate-spin" />}
                          {gc.status || "Active"}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPrintingCard(gc)}
                            className="h-8 gap-1.5 border-border bg-surface text-xs"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Print
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEdit(gc)}
                            className="h-8 gap-1.5 border-border bg-surface text-xs"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border bg-surface-muted px-6 py-3.5">
            <p className="text-xs font-medium text-muted-foreground">
              Showing Page {currentPage} of {totalPages}
              {totalCount > 0 ? ` (${totalCount} total)` : ""}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1 || fetching}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages || fetching}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(editingCard)}
        onOpenChange={(open) => {
          if (!open && !savingEdit) {
            setEditingCard(null);
            setEditError("");
          }
        }}
      >
        <DialogContent className="bg-surface sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Issued Gift Card</DialogTitle>
            <DialogDescription>
              Update recipient details, payment mode, issue date, or status for{" "}
              <span className="font-semibold text-foreground">{editingCard?.code}</span>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} className="space-y-4">
            {editError && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label className="mb-1.5 block">Giftcard Number</Label>
                <Input readOnly value={editingCard?.code || ""} className="bg-surface-muted" />
              </div>
              <div>
                <Label className="mb-1.5 block">Amount ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editFormData.value}
                  onChange={(e) =>
                    setEditFormData((prev) => ({ ...prev, value: e.target.value }))
                  }
                  placeholder="0.00"
                  className="border-border bg-surface"
                />
              </div>
            </div>

            <div>
              <Label className="mb-1.5 block">
                Recipient Name <span className="text-destructive">*</span>
              </Label>
              <Input
                type="text"
                required
                value={editFormData.recipientName}
                onChange={(e) =>
                  setEditFormData((prev) => ({ ...prev, recipientName: e.target.value }))
                }
                className="border-border bg-surface"
              />
            </div>

            <div>
              <Label className="mb-1.5 block">Phone Number</Label>
              <div className="flex gap-2">
                <div className="w-2/5">
                  <Select
                    value={editFormData.countryCode}
                    onValueChange={(val) =>
                      setEditFormData((prev) => ({ ...prev, countryCode: val }))
                    }
                  >
                    <SelectTrigger className="w-full border-border bg-surface">
                      <SelectValue placeholder="Code" />
                    </SelectTrigger>
                    <SelectContent>
                      {countryCodes.map((cc) => (
                        <SelectItem key={`edit-${cc.code}-${cc.country}`} value={cc.code}>
                          {cc.country} ({cc.code})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Input
                  type="tel"
                  value={editFormData.phoneNumber}
                  onChange={(e) =>
                    setEditFormData((prev) => ({ ...prev, phoneNumber: e.target.value }))
                  }
                  className="w-3/5 border-border bg-surface"
                />
              </div>
            </div>

            <div>
              <Label className="mb-1.5 block">Email Address</Label>
              <Input
                type="email"
                value={editFormData.recipientEmail}
                onChange={(e) =>
                  setEditFormData((prev) => ({ ...prev, recipientEmail: e.target.value }))
                }
                className="border-border bg-surface"
              />
              {editFormData.recipientEmail.trim() &&
                editFormData.recipientEmail.trim().toLowerCase() !==
                  String(editingCard?.recipientEmail || "").trim().toLowerCase() && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Saving will send the gift card email to this address.
                  </p>
                )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label className="mb-1.5 block">Issue Date</Label>
                <DatePicker
                  modal
                  value={editFormData.issueDate}
                  onChange={(date) =>
                    setEditFormData((prev) => ({ ...prev, issueDate: date || prev.issueDate }))
                  }
                />
              </div>
              <div>
                <Label className="mb-1.5 block">Status</Label>
                <Select
                  value={editFormData.status}
                  onValueChange={(val) =>
                    setEditFormData((prev) => ({ ...prev, status: val }))
                  }
                >
                  <SelectTrigger className="w-full border-border bg-surface">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="mb-1.5 block">Mode of Payment</Label>
              <PaymentModeSelector
                compact
                paymentMethod={editFormData.paymentMethod}
                cardType={editFormData.cardType}
                onChange={({ paymentMethod, cardType }) =>
                  setEditFormData((prev) => ({ ...prev, paymentMethod, cardType }))
                }
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={savingEdit}
                onClick={() => {
                  setEditingCard(null);
                  setEditError("");
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingEdit}
                className="gap-2 bg-primary text-primary-foreground hover:bg-primary-hover"
              >
                {savingEdit && <Loader2 className="h-4 w-4 animate-spin" />}
                {savingEdit ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <GiftCardReceiptModal
        isOpen={Boolean(printingCard)}
        onClose={() => setPrintingCard(null)}
        giftcard={printingCard}
        fetchFn={employeeFetch}
      />
    </div>
  );
}
