"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Gift, CreditCard, User, Mail, Phone, Loader2, CheckCircle2, AlertCircle, Pencil, Banknote, Printer, Search, X } from "lucide-react";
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
      <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-lg">
        <button
          type="button"
          onClick={() => onChange({ paymentMethod: "Cash", cardType: "" })}
          className={`flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-all cursor-pointer ${
            compact ? "py-2" : "py-2.5"
          } ${
            paymentMethod === "Cash"
              ? "bg-surface text-foreground shadow-sm ring-1 ring-gray-200"
              : "text-gray-600 hover:text-gray-900"
          }`}
        >
          <Banknote className="h-4 w-4" />
          Cash
        </button>
        <button
          type="button"
          onClick={() => onChange({ paymentMethod: "Card", cardType: cardType || "" })}
          className={`flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-all cursor-pointer ${
            compact ? "py-2" : "py-2.5"
          } ${
            paymentMethod === "Card"
              ? "bg-surface text-foreground shadow-sm ring-1 ring-gray-200"
              : "text-gray-600 hover:text-gray-900"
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
                className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border p-3 transition-all cursor-pointer ${
                  isSelected
                    ? "border-secondary bg-blue-50/70 ring-2 ring-blue-600/20"
                    : "border-border bg-surface hover:border-gray-300 hover:bg-surface-muted"
                }`}
              >
                {isSelected && (
                  <CheckCircle2 className="h-4 w-4 text-secondary absolute top-2 right-2" />
                )}
                <img
                  src={card.image}
                  alt={card.label}
                  className={compact ? "h-8 w-auto object-contain" : "h-10 w-auto object-contain"}
                />
                <span className={`text-xs font-semibold ${isSelected ? "text-secondary" : "text-gray-700"}`}>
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
  if (!value) {
    return { countryCode: "+1", phoneNumber: "" };
  }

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

export default function IssueGiftCardPage() {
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
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [codeLookup, setCodeLookup] = useState({
    status: "idle", // idle | checking | valid | invalid
    message: "",
    card: null,
  });
  const [cardSearchQuery, setCardSearchQuery] = useState("");
  const [cardSearchResults, setCardSearchResults] = useState([]);
  const [cardSearchOpen, setCardSearchOpen] = useState(false);
  const [cardSearchLoading, setCardSearchLoading] = useState(false);
  const searchTimerRef = useRef(null);
  const searchBoxRef = useRef(null);
  const [togglingStatusId, setTogglingStatusId] = useState(null);
  const [editingCard, setEditingCard] = useState(null);
  const [editFormData, setEditFormData] = useState({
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
  const lastLookupCodeRef = useRef("");

  const fetchGiftcards = async () => {
    try {
      setFetching(true);
      const res = await fetch("/api/menu/giftcards?view=flat&limit=50");
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setGiftcards(data.data.giftcards);
        }
      }
    } catch (err) {
      console.error("Failed to fetch giftcards", err);
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    fetchGiftcards();
  }, []);

  const lookupGiftCard = useCallback(async (rawCode) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      setCodeLookup({ status: "idle", message: "", card: null });
      setFormData((prev) => ({ ...prev, value: "" }));
      return;
    }

    setCodeLookup({ status: "checking", message: "Checking gift card...", card: null });

    try {
      const res = await fetch(
        `/api/menu/giftcards?code=${encodeURIComponent(code)}&purpose=issue`,
      );
      const data = await res.json();

      if (res.ok && data.success) {
        lastLookupCodeRef.current = code;
        const card = data.data;
        setCodeLookup({
          status: "valid",
          message: card.name
            ? `Valid — ${card.name} ($${Number(card.value).toFixed(2)})`
            : `Valid — $${Number(card.value).toFixed(2)}`,
          card,
        });
        setFormData((prev) => ({
          ...prev,
          code,
          value: String(card.value ?? ""),
        }));
      } else {
        lastLookupCodeRef.current = code;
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

  const scheduleLookup = (code) => {
    if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current);
    lookupTimerRef.current = setTimeout(() => lookupGiftCard(code), 500);
  };

  const searchUnissuedCards = useCallback(async (rawQuery) => {
    const q = String(rawQuery || "").trim();
    setCardSearchLoading(true);
    try {
      const res = await fetch(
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
    setCardSearchOpen(true);
    setCodeLookup({ status: "idle", message: "", card: null });
    lastLookupCodeRef.current = "";
    setFormData((prev) => ({ ...prev, code: "", value: "" }));
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => searchUnissuedCards(val), 250);
  };

  const handleSelectSearchCard = (card) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    const code = String(card.code || "").trim().toUpperCase();
    const { countryCode, phoneNumber } = parsePhoneParts(card.recipientPhone);
    lastLookupCodeRef.current = code;
    setCardSearchQuery(card.name ? `${code} — ${card.name}` : code);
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
    lastLookupCodeRef.current = "";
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
      lastLookupCodeRef.current = "";
      scheduleLookup(nextCode);
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleCodeBlur = () => {
    if (lookupTimerRef.current) clearTimeout(lookupTimerRef.current);
    lookupGiftCard(formData.code);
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

      const res = await fetch("/api/menu/giftcards", {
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
              : "Gift card issued successfully!",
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
        lastLookupCodeRef.current = "";
        setCardSearchQuery("");
        setCardSearchResults([]);
        setCardSearchOpen(false);
        fetchGiftcards();
      } else {
        setErrorMsg(data.message || "Failed to issue gift card");
      }
    } catch (err) {
      setErrorMsg("An unexpected error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async (gc) => {
    const currentStatus = gc.status || "Active";
    const newStatus = currentStatus === "Active" ? "Inactive" : "Active";

    setTogglingStatusId(gc._id);
    try {
      const res = await fetch("/api/menu/giftcards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: gc._id, status: newStatus }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setGiftcards((prev) =>
          prev.map((item) =>
            item._id === gc._id ? { ...item, status: newStatus } : item,
          ),
        );
        toast.success(`Gift card status set to ${newStatus}`);
      } else {
        toast.error(data.message || "Failed to update gift card status");
      }
    } catch {
      toast.error("Failed to update gift card status");
    } finally {
      setTogglingStatusId(null);
    }
  };

  const handleOpenEdit = (gc) => {
    const { countryCode, phoneNumber } = parsePhoneParts(gc.recipientPhone);
    setEditingCard(gc);
    setEditError("");
    setEditFormData({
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

    if (editFormData.paymentMethod === "Card" && !editFormData.cardType) {
      setEditError("Please select a card type (Mastercard, Visa, or Debit).");
      return;
    }

    setSavingEdit(true);
    setEditError("");

    try {
      const payload = {
        id: editingCard._id,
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
        cardType:
          editFormData.paymentMethod === "Card" ? editFormData.cardType : null,
      };

      const res = await fetch("/api/menu/giftcards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        const updated = data.data;
        const prevEmail = String(editingCard.recipientEmail || "").trim().toLowerCase();
        const nextEmail = editFormData.recipientEmail.trim();
        const emailChanged =
          Boolean(nextEmail) && nextEmail.toLowerCase() !== prevEmail;
        const emailSent = Boolean(updated?.emailSent);

        setGiftcards((prev) =>
          prev.map((item) =>
            item._id === editingCard._id ? { ...item, ...updated } : item,
          ),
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
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Issue New Gift Card</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Allocate a gift card to a specific customer with an initial balance.
        </p>
      </div>

      {successMsg && (
        <div className="bg-emerald-50 text-emerald-700 p-4 rounded-lg flex items-center gap-3 border border-emerald-100">
          <CheckCircle2 className="h-5 w-5" />
          <p className="font-medium text-sm">{successMsg}</p>
        </div>
      )}

      {errorMsg && (
        <div className="bg-destructive-soft text-destructive p-4 rounded-lg flex items-center gap-3 border border-red-100">
          <p className="font-medium text-sm">{errorMsg}</p>
        </div>
      )}

      <div className="bg-surface rounded-xl border border-border overflow-hidden shadow-sm">
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Gift Card Details Section */}
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground border-b pb-2 uppercase tracking-wider">
                Card Details
              </h3>
              
              <div ref={searchBoxRef} className="relative">
                <Label className="mb-2 block">Search Gift Card <span className="text-destructive">*</span></Label>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <Input
                    type="text"
                    value={cardSearchQuery}
                    onChange={handleCardSearchChange}
                    onFocus={() => {
                      setCardSearchOpen(true);
                      if (codeLookup.status !== "valid") {
                        searchUnissuedCards(cardSearchQuery);
                      }
                    }}
                    placeholder="Search by code, card name, or recipient..."
                    autoComplete="off"
                    className={`pl-10 pr-16 ${
                      codeLookup.status === "valid"
                        ? "border-emerald-500 focus-visible:ring-emerald-500"
                        : codeLookup.status === "invalid"
                          ? "border-destructive focus-visible:ring-red-500"
                          : ""
                    }`}
                  />
                  <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {cardSearchLoading && (
                      <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                    )}
                    {!cardSearchLoading && codeLookup.status === "valid" && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    )}
                    {(cardSearchQuery || formData.code) && (
                      <button
                        type="button"
                        onClick={handleClearSelectedCard}
                        aria-label="Clear selected gift card"
                        className="rounded p-0.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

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
                          <span className="shrink-0 rounded-md bg-emerald-50 px-2 py-1 text-xs font-black tabular-nums text-emerald-700">
                            ${Number(card.value ?? 0).toFixed(2)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {codeLookup.message && (
                  <p
                    className={`mt-1.5 text-xs font-medium ${
                      codeLookup.status === "valid"
                        ? "text-emerald-700"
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
                <Label className="mb-2 block">Amount <span className="text-destructive">*</span></Label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-muted-foreground sm:text-sm">$</span>
                  <Input
                    type="number"
                    name="value"
                    required
                    min="1"
                    step="0.01"
                    value={formData.value}
                    readOnly={codeLookup.status === "valid"}
                    onChange={handleChange}
                    placeholder="0.00"
                    className={`pl-8 ${codeLookup.status === "valid" ? "bg-surface-muted" : ""}`}
                  />
                </div>
                {codeLookup.status === "valid" && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Amount loaded from gift card — cannot be changed.
                  </p>
                )}
              </div>

              <div>
                <Label className="mb-2 block">Issue Date <span className="text-destructive">*</span></Label>
                <DatePicker 
                  value={formData.issueDate} 
                  onChange={(date) => setFormData((prev) => ({ ...prev, issueDate: date || new Date() }))}
                />
              </div>
            </div>

            {/* Recipient Details Section */}
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-foreground border-b pb-2 uppercase tracking-wider">
                Recipient Details
              </h3>
              
              <div>
                <Label className="mb-2 block">Name <span className="text-destructive">*</span></Label>
                <div className="relative">
                  <User className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <Input
                    type="text"
                    name="recipientName"
                    required
                    value={formData.recipientName}
                    onChange={handleChange}
                    placeholder="John Doe"
                    className="pl-10"
                  />
                </div>
              </div>

              <div>
                <Label className="mb-2 block">Phone Number</Label>
                <div className="flex gap-2">
                  <div className="w-1/3">
                    <Select
                      value={formData.countryCode}
                      onValueChange={(val) => setFormData(prev => ({ ...prev, countryCode: val }))}
                    >
                      <SelectTrigger className="w-full bg-surface">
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
                  <div className="w-2/3 relative">
                    <Phone className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                    <Input
                      type="tel"
                      name="phoneNumber"
                      value={formData.phoneNumber}
                      onChange={handleChange}
                      placeholder="1234567890"
                      className="pl-10"
                    />
                  </div>
                </div>
              </div>

              <div>
                <Label className="mb-2 block">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <Input
                    type="email"
                    name="recipientEmail"
                    value={formData.recipientEmail}
                    onChange={handleChange}
                    placeholder="john@example.com"
                    className="pl-10"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Mode of Payment Section */}
          <div className="space-y-4 pt-2">
            <h3 className="text-sm font-semibold text-foreground border-b pb-2 uppercase tracking-wider">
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

          <div className="pt-4 flex justify-end">
            <Button
              type="submit"
              disabled={
                loading ||
                codeLookup.status !== "valid" ||
                !formData.paymentMethod ||
                (formData.paymentMethod === "Card" && !formData.cardType)
              }
              className="gap-2 bg-secondary hover:bg-secondary-hover text-white"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Gift className="h-4 w-4" />
              )}
              {loading ? "Issuing..." : "Save & Issue Gift Card"}
            </Button>
          </div>
        </form>
      </div>

      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-foreground">Allocated Gift Cards</h2>
          <p className="text-sm text-muted-foreground">A history of all gift cards issued to customers.</p>
        </div>

        <div className="bg-surface rounded-xl border border-border overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-surface-muted">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Code
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Recipient
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Amount
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Payment Mode
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Issue Date
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-surface divide-y divide-gray-200">
                {fetching ? (
                  <tr>
                    <td colSpan="7" className="px-6 py-8 text-center text-muted-foreground">
                      <Loader2 className="h-6 w-6 animate-spin mx-auto text-blue-500 mb-2" />
                      Loading records...
                    </td>
                  </tr>
                ) : giftcards.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="px-6 py-8 text-center text-muted-foreground">
                      No gift cards have been issued yet.
                    </td>
                  </tr>
                ) : (
                  giftcards.map((gc) => {
                    const isActive = (gc.status || "Active") === "Active";
                    const isToggling = togglingStatusId === gc._id;
                    return (
                      <tr key={gc._id} className="hover:bg-surface-muted">
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-foreground">
                          {gc.code}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="text-sm text-foreground font-medium">
                            {gc.recipientName || "—"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {gc.recipientEmail} {gc.recipientEmail && gc.recipientPhone ? "•" : ""} {gc.recipientPhone}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-foreground">
                          ${(gc.value || 0).toFixed(2)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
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
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-muted-foreground">
                          {gc.issueDate ? format(new Date(gc.issueDate), "MMM d, yyyy") : format(new Date(gc.createdAt), "MMM d, yyyy")}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => handleToggleStatus(gc)}
                            title={`Click to mark as ${isActive ? "Inactive" : "Active"}`}
                            className={`px-2.5 py-0.5 inline-flex items-center gap-1 text-xs leading-5 font-semibold rounded-full cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                              isActive
                                ? "bg-green-100 text-green-800 hover:bg-green-200"
                                : "bg-gray-100 text-gray-800 hover:bg-gray-200"
                            }`}
                          >
                            {isToggling && <Loader2 className="h-3 w-3 animate-spin" />}
                            {gc.status || "Active"}
                          </button>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setPrintingCard(gc)}
                              className="gap-1.5 h-8 text-xs"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              Print
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenEdit(gc)}
                              className="gap-1.5 h-8 text-xs"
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
        </div>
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
        <DialogContent className="sm:max-w-lg bg-surface">
          <DialogHeader>
            <DialogTitle>Edit Issued Gift Card</DialogTitle>
            <DialogDescription>
              Update recipient details, issue date, or status for{" "}
              <span className="font-semibold text-foreground">{editingCard?.code}</span>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} className="space-y-4">
            {editError && (
              <div className="bg-destructive-soft text-destructive p-3 rounded-lg flex items-center gap-2 border border-red-100 text-sm">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="mb-1.5 block">Giftcard Number</Label>
                <Input
                  type="text"
                  value={editingCard?.code || ""}
                  readOnly
                  className="bg-surface-muted"
                />
              </div>
              <div>
                <Label className="mb-1.5 block">Amount</Label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-muted-foreground sm:text-sm">$</span>
                  <Input
                    type="text"
                    value={editingCard ? Number(editingCard.value || 0).toFixed(2) : ""}
                    readOnly
                    className="pl-7 bg-surface-muted"
                  />
                </div>
              </div>
            </div>

            <div>
              <Label className="mb-1.5 block">
                Recipient Name <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <Input
                  type="text"
                  required
                  value={editFormData.recipientName}
                  onChange={(e) =>
                    setEditFormData((prev) => ({ ...prev, recipientName: e.target.value }))
                  }
                  placeholder="John Doe"
                  className="pl-10"
                />
              </div>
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
                    <SelectTrigger className="w-full bg-surface">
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
                <div className="w-3/5 relative">
                  <Phone className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <Input
                    type="tel"
                    value={editFormData.phoneNumber}
                    onChange={(e) =>
                      setEditFormData((prev) => ({ ...prev, phoneNumber: e.target.value }))
                    }
                    placeholder="1234567890"
                    className="pl-10"
                  />
                </div>
              </div>
            </div>

            <div>
              <Label className="mb-1.5 block">Email Address</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <Input
                  type="email"
                  value={editFormData.recipientEmail}
                  onChange={(e) =>
                    setEditFormData((prev) => ({ ...prev, recipientEmail: e.target.value }))
                  }
                  placeholder="john@example.com"
                  className="pl-10"
                />
              </div>
              {editFormData.recipientEmail.trim() &&
                editFormData.recipientEmail.trim().toLowerCase() !==
                  String(editingCard?.recipientEmail || "").trim().toLowerCase() && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Saving will send the gift card email to this address.
                  </p>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="mb-1.5 block">Issue Date</Label>
                <DatePicker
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
                  <SelectTrigger className="w-full bg-surface">
                    <SelectValue placeholder="Select status" />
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
                className="gap-2 bg-secondary hover:bg-secondary-hover text-white"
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
      />
    </div>
  );
}
