"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { format } from "date-fns";
import { Loader2, Search, Eye, History, CreditCard, User, Gift } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import PrintPreviewModal from "@/components/receipts/PrintPreviewModal";
import { employeeFetch } from "@/lib/employeeFetch";

export default function GiftCardDetailsTab() {
  const [fetching, setFetching] = useState(true);
  const [giftcards, setGiftcards] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [receiptLoadingId, setReceiptLoadingId] = useState(null);
  const [openCardId, setOpenCardId] = useState(null);
  const returnCardIdRef = useRef(null);
  const [orderNumberById, setOrderNumberById] = useState({});
  const [resolvingOrderIds, setResolvingOrderIds] = useState(false);

  const fetchGiftcards = async (search = "", page = 1) => {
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
      toast.error("Failed to fetch gift card details");
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    const delay = searchTerm.trim() ? 300 : 0;
    const handle = setTimeout(() => {
      fetchGiftcards(searchTerm, currentPage);
    }, delay);
    return () => clearTimeout(handle);
  }, [searchTerm, currentPage]);

  const filteredGiftcards = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();
    if (!search) return giftcards;
    const searchDigits = search.replace(/\D/g, "");
    return giftcards.filter((gc) => {
      const phoneRaw = String(gc.recipientPhone || "").toLowerCase();
      const phoneDigits = phoneRaw.replace(/\D/g, "");
      return (
        gc.code?.toLowerCase().includes(search) ||
        gc.name?.toLowerCase().includes(search) ||
        gc.recipientName?.toLowerCase().includes(search) ||
        gc.recipientEmail?.toLowerCase().includes(search) ||
        phoneRaw.includes(search) ||
        (searchDigits.length > 0 && phoneDigits.includes(searchDigits))
      );
    });
  }, [giftcards, searchTerm]);

  const resolveHistoryOrderNumbers = async (history) => {
    const ids = [
      ...new Set(
        (Array.isArray(history) ? history : [])
          .filter(
            (h) =>
              h?.orderId &&
              !(h.orderNumber != null && String(h.orderNumber).trim()) &&
              !orderNumberById[String(h.orderId)]
          )
          .map((h) => String(h.orderId))
      ),
    ];
    if (ids.length === 0) return;

    setResolvingOrderIds(true);
    try {
      const pairs = await Promise.all(
        ids.map(async (id) => {
          try {
            const res = await employeeFetch(`/api/orders/${encodeURIComponent(id)}`);
            const json = await res.json();
            const num = json?.success ? json.data?.orderNumber : null;
            return [id, num != null ? String(num) : null];
          } catch {
            return [id, null];
          }
        })
      );
      setOrderNumberById((prev) => {
        const next = { ...prev };
        for (const [id, num] of pairs) {
          if (num) next[id] = num;
        }
        return next;
      });
    } finally {
      setResolvingOrderIds(false);
    }
  };

  const openOrderReceipt = async (orderId, e) => {
    e?.preventDefault();
    e?.stopPropagation();
    if (!orderId || receiptLoadingId) return;

    try {
      setReceiptLoadingId(String(orderId));
      const res = await employeeFetch(`/api/orders/${encodeURIComponent(orderId)}`);
      const json = await res.json();
      if (!json.success || !json.data) {
        toast.error(json.message || "Order not found");
        return;
      }
      if (json.data.orderNumber) {
        setOrderNumberById((prev) => ({
          ...prev,
          [String(orderId)]: String(json.data.orderNumber),
        }));
      }
      setReceiptOrder(json.data);
      // Close the Radix Dialog before showing PrintPreviewModal so Radix's
      // body pointer-events: none and FocusScope do not freeze the receipt overlay.
      returnCardIdRef.current = openCardId;
      setOpenCardId(null);
      setReceiptOpen(true);
    } catch {
      toast.error("Failed to load order receipt");
    } finally {
      setReceiptLoadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-5 rounded-xl border border-border bg-surface p-6 shadow-sm">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by code, name, email, or phone..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full border-border bg-surface-muted pl-9"
          />
        </div>

        <div className="overflow-x-auto rounded-md border border-border">
          <Table>
            <TableHeader className="bg-surface-muted">
              <TableRow>
                <TableHead className="w-16">S.No</TableHead>
                <TableHead>Giftcard No</TableHead>
                <TableHead>Gift Card Name</TableHead>
                <TableHead>Recipient</TableHead>
                <TableHead>Initial Amount</TableHead>
                <TableHead>Balance</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fetching ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center">
                    <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-primary" />
                    <span className="text-muted-foreground">Loading gift cards...</span>
                  </TableCell>
                </TableRow>
              ) : filteredGiftcards.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                    No issued gift cards found.
                  </TableCell>
                </TableRow>
              ) : (
                filteredGiftcards.map((gc, index) => (
                  <TableRow key={gc._id} className="hover:bg-surface-muted/60">
                    <TableCell className="font-medium">{(currentPage - 1) * 10 + index + 1}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <CreditCard className="h-4 w-4 text-muted-foreground" />
                        <span className="font-mono font-medium text-foreground">{gc.code}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      {gc.name || "—"}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">{gc.recipientName}</div>
                      <div className="text-xs text-muted-foreground">{gc.recipientEmail}</div>
                      {gc.recipientPhone && (
                        <div className="text-xs text-muted-foreground">{gc.recipientPhone}</div>
                      )}
                    </TableCell>
                    <TableCell>${Number(gc.value || 0).toFixed(2)}</TableCell>
                    <TableCell>
                      <span
                        className={`font-semibold ${
                          (gc.balance ?? gc.value) > 0 ? "text-foreground" : "text-foreground"
                        }`}
                      >
                        ${Number(gc.balance ?? gc.value ?? 0).toFixed(2)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Dialog
                        open={openCardId === gc._id}
                        onOpenChange={(open) => {
                          if (open) {
                            setOpenCardId(gc._id);
                            resolveHistoryOrderNumbers(gc.history);
                          } else {
                            setOpenCardId(null);
                          }
                        }}
                      >
                        <DialogTrigger asChild>
                          <Button variant="outline" size="sm" className="gap-2 border-border">
                            <Eye className="h-4 w-4" />
                            View
                          </Button>
                        </DialogTrigger>
                        <DialogContent
                          className="bg-surface sm:max-w-2xl"
                          onPointerDownOutside={(e) => {
                            if (receiptOpen) e.preventDefault();
                          }}
                          onInteractOutside={(e) => {
                            if (receiptOpen) e.preventDefault();
                          }}
                          onFocusOutside={(e) => {
                            if (receiptOpen) e.preventDefault();
                          }}
                          onEscapeKeyDown={(e) => {
                            if (receiptOpen) {
                              e.preventDefault();
                              setReceiptOpen(false);
                              setReceiptOrder(null);
                            }
                          }}
                        >
                          <DialogHeader>
                            <DialogTitle className="flex items-center gap-2 text-xl">
                              <Gift className="h-5 w-5 text-foreground" />
                              Gift Card Details
                            </DialogTitle>
                          </DialogHeader>

                          <div className="space-y-5 pt-3">
                            <div className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-surface-muted p-4">
                              <div>
                                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                  Giftcard Number
                                </p>
                                <p className="font-mono font-semibold text-foreground">{gc.code}</p>
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                  Status
                                </p>
                                <p
                                  className={`font-semibold ${
                                    (gc.balance ?? gc.value) > 0
                                      ? "text-forground"
                                      : "text-foreground"
                                  }`}
                                >
                                  {(gc.balance ?? gc.value) > 0 ? "Active" : "Depleted"}
                                </p>
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                  Recipient Info
                                </p>
                                <div className="flex items-start gap-2">
                                  <User className="mt-0.5 h-4 w-4 text-muted-foreground" />
                                  <div className="text-sm">
                                    <p className="font-medium text-foreground">
                                      {gc.recipientName}
                                    </p>
                                    <p className="text-muted-foreground">{gc.recipientEmail}</p>
                                    <p className="text-muted-foreground">{gc.recipientPhone}</p>
                                  </div>
                                </div>
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                  Value Summary
                                </p>
                                <p className="text-sm">
                                  <span className="text-muted-foreground">Initial:</span> $
                                  {Number(gc.value || 0).toFixed(2)}
                                </p>
                                <p className="text-sm font-semibold">
                                  <span className="font-normal text-muted-foreground">
                                    Balance:
                                  </span>{" "}
                                  ${Number(gc.balance ?? gc.value ?? 0).toFixed(2)}
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Issued:{" "}
                                  {gc.issueDate
                                    ? format(new Date(gc.issueDate), "MMM d, yyyy")
                                    : "N/A"}
                                </p>
                              </div>
                            </div>

                            <div>
                              <h4 className="mb-3 flex items-center gap-2 border-b border-border pb-2 font-semibold text-foreground">
                                <History className="h-4 w-4" />
                                Usage History
                              </h4>
                              {!gc.history || gc.history.length === 0 ? (
                                <p className="rounded-lg border border-dashed border-border bg-surface-muted py-4 text-center text-sm text-muted-foreground">
                                  No usage history found for this gift card.
                                </p>
                              ) : (
                                <div className="overflow-hidden rounded-md border border-border">
                                  <Table>
                                    <TableHeader className="bg-surface-muted">
                                      <TableRow>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Amount Used</TableHead>
                                        <TableHead>Balance After</TableHead>
                                        <TableHead>Ref / Note</TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {gc.history.map((h, i) => {
                                        const orderNumber =
                                          (h?.orderNumber != null && String(h.orderNumber).trim()) ||
                                          (h?.orderId && orderNumberById[String(h.orderId)]) ||
                                          null;
                                        return (
                                          <TableRow key={i}>
                                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                              {format(new Date(h.usedAt), "MMM d, yyyy HH:mm")}
                                            </TableCell>
                                            <TableCell className="font-medium text-foreground">
                                              -${Number(h.amountUsed || 0).toFixed(2)}
                                            </TableCell>
                                            <TableCell className="font-medium text-foreground">
                                              ${Number(h.balanceAfter || 0).toFixed(2)}
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                              {h.orderId || h.orderNumber ? (
                                                <div className="flex flex-wrap items-center gap-2">
                                                  <span>
                                                    {orderNumber
                                                      ? `Order #${orderNumber}`
                                                      : resolvingOrderIds
                                                        ? "Order…"
                                                        : h.note || "Order"}
                                                  </span>
                                                  {h.orderId && (
                                                    <Button
                                                      type="button"
                                                      variant="ghost"
                                                      size="sm"
                                                      className="h-7 gap-1 bg-secondary px-2 text-secondary-foreground hover:bg-secondary-hover"
                                                      disabled={
                                                        receiptLoadingId === String(h.orderId)
                                                      }
                                                      onClick={(e) => openOrderReceipt(h.orderId, e)}
                                                    >
                                                      {receiptLoadingId === String(h.orderId) ? (
                                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                      ) : (
                                                        <Eye className="h-3.5 w-3.5" />
                                                      )}
                                                      View Bill
                                                    </Button>
                                                  )}
                                                </div>
                                              ) : (
                                                h.note || "—"
                                              )}
                                            </TableCell>
                                          </TableRow>
                                        );
                                      })}
                                    </TableBody>
                                  </Table>
                                </div>
                              )}
                            </div>
                          </div>
                        </DialogContent>
                      </Dialog>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between rounded-md border border-border bg-surface-muted px-6 py-3.5">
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

      <PrintPreviewModal
        isOpen={receiptOpen}
        onClose={() => {
          setReceiptOpen(false);
          setReceiptOrder(null);
          if (returnCardIdRef.current) {
            const cardId = returnCardIdRef.current;
            returnCardIdRef.current = null;
            setOpenCardId(cardId);
          }
        }}
        printType="customer"
        order={receiptOrder}
        taxBreakdown={receiptOrder?.taxBreakdown || []}
        restaurantDetails={receiptOrder?.restaurantDetails || null}
        serverName={receiptOrder?.processedByName || "Server"}
        guestCount={receiptOrder?.guestCount}
      />
    </div>
  );
}
