"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Trash2,
  CheckCircle2,
  Download,
  Gift,
  Calendar as CalendarIcon,
  MoreHorizontal,
  Edit,
  Loader2,
  Search,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DatePicker } from "@/components/ui/date-picker";
import DeleteDialog from "@/components/common/DeleteDialog";
import { employeeFetch } from "@/lib/employeeFetch";

export default function CreateGiftCardTab() {
  const router = useRouter();
  const formRef = useRef(null);
  const nameInputRef = useRef(null);
  const pendingScrollToFormRef = useRef(false);
  const [giftcards, setGiftcards] = useState([]);
  const [loading, setLoading] = useState(true);

  const [giftcardName, setGiftcardName] = useState("");
  const [discountValue, setDiscountValue] = useState("");
  const [validFrom, setValidFrom] = useState(undefined);
  const [validUntil, setValidUntil] = useState(undefined);
  const [stickerCount, setStickerCount] = useState(1);

  const [editingId, setEditingId] = useState(null);
  const [deleteId, setDeleteId] = useState(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [tableSearch, setTableSearch] = useState("");

  const fetchGiftcards = useCallback(async (page = 1, search = tableSearch) => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });
      const q = String(search || "").trim();
      if (q) params.set("search", q);
      const res = await employeeFetch(`/api/menu/giftcards?${params.toString()}`);
      const json = await res.json();
      if (json.success) {
        setGiftcards(json.data.batches || []);
        setCurrentPage(json.data.pagination?.page || 1);
        setTotalPages(json.data.pagination?.totalPages || 1);
      } else {
        toast.error(json.message || "Failed to load gift cards");
      }
    } catch {
      toast.error("Failed to load gift cards");
    } finally {
      setLoading(false);
    }
  }, [tableSearch]);

  useEffect(() => {
    let active = true;
    const delay = tableSearch.trim() ? 300 : 0;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({
        page: String(currentPage),
        limit: "10",
      });
      const q = tableSearch.trim();
      if (q) params.set("search", q);
      setLoading(true);
      employeeFetch(`/api/menu/giftcards?${params.toString()}`)
        .then((res) => res.json())
        .then((json) => {
          if (!active) return;
          if (json.success) {
            setGiftcards(json.data.batches || []);
            setCurrentPage(json.data.pagination?.page || 1);
            setTotalPages(json.data.pagination?.totalPages || 1);
          } else {
            toast.error(json.message || "Failed to load gift cards");
          }
        })
        .catch(() => {
          if (active) toast.error("Failed to load gift cards");
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [currentPage, tableSearch]);

  const resetForm = () => {
    setEditingId(null);
    setGiftcardName("");
    setDiscountValue("");
    setValidFrom(undefined);
    setValidUntil(undefined);
    setStickerCount(1);
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!giftcardName.trim()) {
      toast.error("Please enter a gift card name.");
      return;
    }

    const value = parseFloat(discountValue);
    if (isNaN(value) || value <= 0) {
      toast.error("Please enter a valid gift card value.");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: giftcardName.trim(),
        discountType: "amount",
        value,
        validFrom: validFrom ? format(validFrom, "yyyy-MM-dd") : null,
        validUntil: validUntil ? format(validUntil, "yyyy-MM-dd") : null,
        count: stickerCount,
      };

      const url = editingId ? `/api/menu/giftcards/${editingId}` : "/api/menu/giftcards";
      const method = editingId ? "PUT" : "POST";

      const res = await employeeFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(editingId ? "Gift card batch updated successfully" : json.message);
        fetchGiftcards(currentPage);
        resetForm();
      } else {
        toast.error(json.message || "Action failed");
      }
    } catch {
      toast.error(`Failed to ${editingId ? "update" : "generate"} gift cards`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditClick = (g) => {
    setEditingId(g._id);
    setGiftcardName(g.name || "");
    setDiscountValue(String(g.value ?? ""));
    setValidFrom(g.validFrom ? new Date(g.validFrom) : undefined);
    setValidUntil(g.validUntil ? new Date(g.validUntil) : undefined);
    setStickerCount(g.count || 1);
    pendingScrollToFormRef.current = true;
    setTimeout(() => {
      if (formRef.current) {
        formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      // Also scroll any scrollable ancestor container to top
      let parent = formRef.current?.parentElement;
      while (parent) {
        const style = window.getComputedStyle(parent);
        if (/(auto|scroll)/.test(style.overflowY) && parent.scrollTop > 0) {
          parent.scrollTo({ top: 0, behavior: "smooth" });
        }
        parent = parent.parentElement;
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
      nameInputRef.current?.focus({ preventScroll: true });
    }, 100);
  };

  const handleToggleStatus = async (id, currentStatus) => {
    const newStatus = currentStatus === "Active" ? "Inactive" : "Active";
    try {
      const res = await employeeFetch(`/api/menu/giftcards/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(`Batch status set to ${newStatus}`);
        fetchGiftcards(currentPage);
      } else {
        toast.error(json.message || "Failed to update status");
      }
    } catch {
      toast.error("Failed to update status");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteId) return;
    try {
      const res = await employeeFetch(`/api/menu/giftcards/${deleteId}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Gift card batch deleted");
        fetchGiftcards(currentPage);
      } else {
        toast.error(json.message || "Failed to delete gift card");
      }
    } catch {
      toast.error("Failed to delete gift card");
    } finally {
      setDeleteId(null);
      setIsDeleteDialogOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      <form ref={formRef} onSubmit={handleGenerate} className="grid grid-cols-1 gap-6 lg:grid-cols-12 scroll-mt-4">
        <div className="lg:col-span-8">
          <Card className="overflow-hidden border-border bg-surface shadow-sm">
            <CardHeader className="border-b border-border bg-surface-muted/60 pb-4">
              <CardTitle className="text-lg font-bold text-foreground">
                {editingId ? "Edit Gift Card Batch" : "Gift Card Configuration"}
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                Define batch name, validity dates, and monetary value.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 p-6">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-foreground">
                  Gift Card Name (Optional Gift Card Number) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Gift className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    ref={nameInputRef}
                    type="text"
                    placeholder="e.g. Welcome Gift"
                    value={giftcardName}
                    onChange={(e) => setGiftcardName(e.target.value.toUpperCase())}
                    className="h-11 bg-surface pl-10 font-medium border-border"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="flex flex-col space-y-2">
                  <label className="text-sm font-semibold text-foreground">Valid From</label>
                  <DatePicker
                    value={validFrom}
                    onChange={setValidFrom}
                    placeholder="Pick a start date"
                  />
                </div>
                <div className="flex flex-col space-y-2">
                  <label className="text-sm font-semibold text-foreground">Valid Until</label>
                  <DatePicker
                    value={validUntil}
                    onChange={setValidUntil}
                    placeholder="Pick an expiry date"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-foreground">
                    Amount Value ($) <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="h-11 bg-surface font-medium border-border"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-5 lg:col-span-4">
          <Card className="border-border bg-surface shadow-sm">
            <CardHeader className="border-b border-border bg-surface-muted/60 pb-4">
              <CardTitle className="text-base font-bold text-foreground">
                {editingId ? "Batch Card Count" : "Batch Options"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 p-6">
              <label className="flex justify-between text-sm font-semibold text-foreground">
                <span>{editingId ? "Total Cards" : "Number to Generate"}</span>
                <span className="font-bold text-foreground">{stickerCount}</span>
              </label>
              <input
                type="range"
                min="1"
                max="100"
                value={stickerCount}
                onChange={(e) => setStickerCount(parseInt(e.target.value, 10))}
                className="w-full text-primary"
              />
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="h-12 w-full gap-2 bg-primary text-primary-foreground font-bold shadow-sm hover:bg-primary-hover"
            >
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingId
                ? `Update Gift Card (Total: ${stickerCount})`
                : `Generate ${stickerCount} Gift Card${stickerCount > 1 ? "s" : ""}`}
            </Button>
            {editingId && (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full border-border bg-surface font-semibold text-foreground"
                onClick={resetForm}
              >
                Cancel Edit
              </Button>
            )}
          </div>
        </div>
      </form>

      <Card className="overflow-hidden border-border bg-surface shadow-sm">
        <CardHeader className="flex flex-col gap-3 border-b border-border px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base font-bold text-foreground">
            Gift Card Batches
          </CardTitle>
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, code, email, phone, or status..."
              value={tableSearch}
              onChange={(e) => {
                setTableSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full border-border bg-surface-muted pl-9"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-surface-muted">
                <TableRow>
                  <TableHead className="w-16 px-6 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    S.No
                  </TableHead>
                  <TableHead className="px-6 py-3.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Batch Name &amp; Details
                  </TableHead>
                  <TableHead className="px-6 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Value
                  </TableHead>
                  <TableHead className="px-6 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Validity Period
                  </TableHead>
                  <TableHead className="px-6 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Print
                  </TableHead>
                  <TableHead className="px-6 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Status
                  </TableHead>
                  <TableHead className="px-6 py-3.5 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                      <Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin text-primary" />
                      Loading gift card batches...
                    </TableCell>
                  </TableRow>
                ) : giftcards.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-24 text-center text-sm text-muted-foreground">
                      No gift card batches found.
                    </TableCell>
                  </TableRow>
                ) : (
                  giftcards.map((g, index) => (
                    <TableRow key={g._id} className="hover:bg-surface-muted/60">
                      <TableCell className="px-6 py-3.5 text-center text-sm font-medium text-muted-foreground">
                        {(currentPage - 1) * 10 + index + 1}
                      </TableCell>
                      <TableCell className="px-6 py-3.5">
                        <div className="flex flex-col">
                          <span className="flex items-center gap-2 font-mono text-sm font-bold text-foreground">
                            <Gift className="h-4 w-4 text-foreground" />
                            {g.name || "No Name"}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {g.count} Card{g.count > 1 ? "s" : ""}{" "}
                            {g.issueDate
                              ? `issued on ${new Date(g.issueDate).toLocaleDateString()}`
                              : `generated on ${new Date(g.createdAt).toLocaleDateString()}`}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-6 py-3.5 text-center text-sm font-bold text-foreground">
                        ${Number(g.value || 0).toFixed(2)}
                      </TableCell>
                      <TableCell className="px-6 py-3.5 text-center">
                        <div className="flex flex-col items-center gap-1">
                          {g.validFrom && (
                            <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-muted px-2 py-0.5 text-xs font-medium text-foreground">
                              <CalendarIcon className="h-3 w-3 text-muted-foreground" />
                              From: {new Date(g.validFrom).toLocaleDateString()}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-muted px-2 py-0.5 text-xs font-medium text-foreground">
                            <CalendarIcon className="h-3 w-3 text-muted-foreground" />
                            {g.validUntil
                              ? `To: ${new Date(g.validUntil).toLocaleDateString()}`
                              : "Never expires"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-6 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => router.push(`/sales/giftcards/print/${g._id}`)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface-muted px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-secondary-soft hover:text-secondary"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDFs ({g.count})
                        </button>
                      </TableCell>
                      <TableCell className="px-6 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(g._id, g.status)}
                          className="cursor-pointer"
                        >
                          {g.status === "Active" ? (
                            <Badge className="inline-flex items-center gap-1 border-none bg-success-soft px-2.5 py-1 text-xs font-semibold text-success hover:bg-success-soft">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Active
                            </Badge>
                          ) : (
                            <Badge className="border-none bg-surface-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-surface-muted">
                              Inactive
                            </Badge>
                          )}
                        </button>
                      </TableCell>
                      <TableCell className="px-6 py-3.5 text-center">
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 border border-border text-muted-foreground hover:text-foreground"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-40 bg-surface"
                            onCloseAutoFocus={(e) => {
                              if (pendingScrollToFormRef.current) {
                                e.preventDefault();
                                pendingScrollToFormRef.current = false;
                              }
                            }}
                          >
                            <DropdownMenuItem
                              className="cursor-pointer font-medium text-foreground focus:bg-secondary focus:text-secondary-foreground"
                              onClick={() => handleEditClick(g)}
                            >
                              <Edit className="mr-2 h-4 w-4" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="cursor-pointer font-medium text-foreground focus:bg-destructive focus:text-destructive-foreground"
                              onClick={() => {
                                setDeleteId(g._id);
                                setIsDeleteDialogOpen(true);
                              }}
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border bg-surface-muted px-6 py-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                Showing Page {currentPage} of {totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1 || loading}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages || loading}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <DeleteDialog
        isOpen={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        onConfirm={handleDeleteConfirm}
        title="Delete Batch"
        description="Are you sure you want to delete this entire batch of gift cards? This action cannot be undone."
      />
    </div>
  );
}
