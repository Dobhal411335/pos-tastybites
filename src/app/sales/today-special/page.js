"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Edit,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import SalesNavMenuButton from "@/components/employee/SalesNavMenuButton";
import DeleteDialog from "@/components/common/DeleteDialog";
import { employeeFetch } from "@/lib/employeeFetch";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  getTodayDayContext,
  isDayDiscountManagerRole,
} from "@/lib/orders/dayDiscount";
import { cn } from "@/lib/utils";

const WEEK_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function getVariantPriceSummary(special) {
  const variants = Array.isArray(special?.variants)
    ? special.variants.filter((v) => v && v.status !== false)
    : [];
  if (variants.length === 0) return "$0.00";
  const prices = variants.map((v) => Number(v.price) || 0);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max
    ? `$${min.toFixed(2)}`
    : `$${min.toFixed(2)} – $${max.toFixed(2)}`;
}

export default function TodaySpecialPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const isAuthorized = isDayDiscountManagerRole(user?.role);

  const [loading, setLoading] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [togglingWholeToday, setTogglingWholeToday] = useState(false);
  const [specials, setSpecials] = useState([]);
  const [todayContext, setTodayContext] = useState(() => getTodayDayContext());
  const [searchQuery, setSearchQuery] = useState("");

  // IDs selected for today's weekday
  const [selectedForTodayIds, setSelectedForTodayIds] = useState([]);

  // Continuation modal (Sunday to Saturday)
  const [isDayModalOpen, setIsDayModalOpen] = useState(false);
  const [modalDays, setModalDays] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const todayWeekday = todayContext?.weekday || getTodayDayContext().weekday;

  const syncTodaySelectionFromSpecials = useCallback((list, weekday) => {
    const ids = (Array.isArray(list) ? list : [])
      .filter((s) => Array.isArray(s.activeDays) && s.activeDays.includes(weekday))
      .map((s) => String(s._id));
    setSelectedForTodayIds(ids);
  }, []);

  const loadSpecials = useCallback(async () => {
    setLoading(true);
    try {
      const res = await employeeFetch("/api/sales/today-special");
      const json = await res.json();
      if (json.success) {
        const list = json.data?.specials || [];
        const ctx = json.data?.context || getTodayDayContext();
        setSpecials(list);
        setTodayContext(ctx);
        syncTodaySelectionFromSpecials(list, ctx.weekday);
      } else {
        toast.error(json.message || "Failed to load Today Specials");
      }
    } catch {
      toast.error("Failed to load Today Specials");
    } finally {
      setLoading(false);
    }
  }, [syncTodaySelectionFromSpecials]);

  useEffect(() => {
    if (!authLoading && isAuthorized) {
      loadSpecials();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, isAuthorized, loadSpecials]);

  const selectedSet = useMemo(
    () => new Set(selectedForTodayIds.map(String)),
    [selectedForTodayIds],
  );

  const filteredSpecials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return specials;
    return specials.filter(
      (s) =>
        s.name?.toLowerCase().includes(q) ||
        s.productCode?.toLowerCase().includes(q),
    );
  }, [specials, searchQuery]);

  const todayAssignedSpecials = useMemo(
    () =>
      specials.filter(
        (s) =>
          Array.isArray(s.activeDays) && s.activeDays.includes(todayWeekday),
      ),
    [specials, todayWeekday],
  );

  const isWholeTodayActive = useMemo(() => {
    if (todayAssignedSpecials.length === 0) return false;
    return todayAssignedSpecials.some((s) => s.status === "Active");
  }, [todayAssignedSpecials]);

  const toggleSelectForToday = (id) => {
    const key = String(id);
    setSelectedForTodayIds((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
    );
  };

  const handleToggleSingleStatus = async (special) => {
    const nextStatus = special.status === "Active" ? "Inactive" : "Active";
    try {
      const res = await employeeFetch("/api/sales/today-special", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggleSingle",
          id: special._id,
          status: nextStatus,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setSpecials((prev) =>
          prev.map((s) => (s._id === special._id ? json.data : s)),
        );
        toast.success(`${special.name} marked ${nextStatus}`);
      } else {
        toast.error(json.message || "Failed to update status");
      }
    } catch {
      toast.error("Failed to update status");
    }
  };

  const handleToggleWholeToday = async () => {
    if (todayAssignedSpecials.length === 0) {
      toast.error(`No specials are saved for ${todayWeekday} yet.`);
      return;
    }
    const nextActive = !isWholeTodayActive;
    setTogglingWholeToday(true);
    try {
      const res = await employeeFetch("/api/sales/today-special", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggleWholeToday",
          active: nextActive,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setSpecials(json.data?.specials || []);
        toast.success(
          `All specials for ${todayWeekday} marked ${nextActive ? "Active" : "Inactive"}`,
        );
      } else {
        toast.error(json.message || "Failed to update today's specials");
      }
    } catch {
      toast.error("Failed to update today's specials");
    } finally {
      setTogglingWholeToday(false);
    }
  };

  const confirmDeleteSpecial = async () => {
    const special = deleteTarget;
    if (!special) return;
    try {
      const res = await employeeFetch(
        `/api/sales/today-special/${special._id}`,
        { method: "DELETE" },
      );
      const json = await res.json();
      if (json.success) {
        toast.success("Today Special deleted");
        setSpecials((prev) => prev.filter((s) => s._id !== special._id));
        setSelectedForTodayIds((prev) =>
          prev.filter((id) => id !== String(special._id)),
        );
      } else {
        toast.error(json.message || "Failed to delete");
      }
    } catch {
      toast.error("Failed to delete Today Special");
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleOpenSaveModal = () => {
    setModalDays([todayWeekday]);
    setIsDayModalOpen(true);
  };

  const toggleModalDay = (day) => {
    setModalDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleConfirmSaveSchedule = async () => {
    setSavingSchedule(true);
    try {
      const res = await employeeFetch("/api/sales/today-special", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "saveSchedule",
          specialIds: selectedForTodayIds,
          days: modalDays,
        }),
      });
      const json = await res.json();
      if (json.success) {
        const list = json.data?.specials || [];
        const ctx = json.data?.context || todayContext;
        setSpecials(list);
        setTodayContext(ctx);
        syncTodaySelectionFromSpecials(list, ctx.weekday);
        setIsDayModalOpen(false);
        toast.success(
          selectedForTodayIds.length > 0
            ? `Saved ${selectedForTodayIds.length} special(s) for ${modalDays.join(", ") || "no days"}`
            : `Cleared specials for ${ctx.weekday}`,
        );
      } else {
        toast.error(json.message || "Failed to save schedule");
      }
    } catch {
      toast.error("Failed to save schedule");
    } finally {
      setSavingSchedule(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-muted">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-surface-muted p-6">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-600" />
          <h1 className="text-lg font-bold text-foreground">Access Restricted</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Only Manager Terminal or Admin roles can manage Today Specials.
          </p>
          <Button
            type="button"
            onClick={() => router.push("/sales/floor")}
            className="mt-5"
          >
            Back to Floor
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-muted">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-border bg-surface px-4 py-3.5 shadow-xs sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => router.push("/sales/floor")}
              className="gap-1.5"
            >
              <ArrowLeft className="h-4 w-4" />
              Floor
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-rose-600" />
                <h1 className="text-lg font-bold text-foreground sm:text-xl">
                  Today Special for {todayWeekday}
                </h1>
              </div>
              <p className="text-xs text-muted-foreground">
                Create special items or pick existing products to feature on{" "}
                {todayWeekday} and other days of the week.
              </p>
            </div>
          </div>

        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        {/* Form Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3.5 shadow-xs">
          <div>
            <h2 className="text-sm font-bold text-foreground sm:text-base">
              Manage {todayWeekday} Specials
            </h2>
            <p className="text-xs text-muted-foreground">
              Toggle whole-day availability, refresh list, or create a new Today
              Special product.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Whole Today Active / Inactive toggle */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={togglingWholeToday || todayAssignedSpecials.length === 0}
              onClick={handleToggleWholeToday}
              className={cn(
                "gap-1.5 font-semibold",
                isWholeTodayActive
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-border bg-surface-muted text-foreground hover:bg-surface-muted",
              )}
            >
              {togglingWholeToday ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    isWholeTodayActive ? "bg-emerald-500" : "bg-zinc-400",
                  )}
                />
              )}
              Whole {todayWeekday}:{" "}
              {isWholeTodayActive ? "Active" : "Inactive"}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadSpecials}
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>

            <Button
              asChild
              size="sm"
              className="gap-1.5 bg-primary text-foreground hover:bg-primary-hover"
            >
              <Link href="/sales/today-special/new">
                <Plus className="h-4 w-4" />
                Create Today Special Product
              </Link>
            </Button>
          </div>
        </div>
        {/* Selected for Today Summary Card */}
        <Card className="border-border bg-surface shadow-xs">
          <CardHeader className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-bold text-foreground">
                Selected for {todayWeekday} ({selectedForTodayIds.length})
              </CardTitle>
              <CardDescription className="text-xs">
                {selectedForTodayIds.length === 0
                  ? `No specials selected for ${todayWeekday} yet. Choose existing products from the table below or create a new one.`
                  : `${selectedForTodayIds.length} product(s) selected for ${todayWeekday}. Click "Save for ${todayWeekday}" to apply and optionally continue for other weekdays.`}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {selectedForTodayIds.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedForTodayIds([])}
                >
                  Clear Today
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={handleOpenSaveModal}
                disabled={specials.length === 0}
                className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <Save className="h-4 w-4" />
                Save for {todayWeekday}
              </Button>
            </div>
          </CardHeader>
          {selectedForTodayIds.length > 0 && (
            <CardContent className="pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {specials
                  .filter((s) => selectedSet.has(String(s._id)))
                  .map((s) => {
                    const code = String(s.productCode || "").trim();
                    const isActive = s.status === "Active";
                    return (
                      <div
                        key={s._id}
                        className={cn(
                          "relative flex flex-col justify-between overflow-hidden rounded-md border-2 text-left shadow-sm transition-colors",
                          isActive
                            ? "border-emerald-300 bg-emerald-50/70"
                            : "border-border bg-surface-muted opacity-75",
                        )}
                      >
                        {/* Top: Code badge + Product Name + Remove button */}
                        <div className="flex min-h-[68px] items-start justify-between gap-1.5 px-2.5 py-3">
                          <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-extrabold leading-snug text-foreground">
                            {code ? (
                              <span className="shrink-0 rounded-md border border-primary-hover bg-primary px-1 py-0.5 text-[11px] text-foreground">
                                {code}
                              </span>
                            ) : null}
                            <span className="min-w-0 flex-1 line-clamp-2">
                              {s.name}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleSelectForToday(s._id)}
                            className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-surface/95 hover:text-foreground"
                            aria-label={`Remove ${s.name} from today`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Bottom 2-column bar: Price | Status */}
                        <div className="mt-auto grid w-full grid-cols-2 gap-0 border-t border-border">
                          <span className="flex min-w-0 items-center justify-center bg-sky-700 px-2 py-2 text-sm font-black tabular-nums text-white">
                            {getVariantPriceSummary(s)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleSingleStatus(s)}
                            className={cn(
                              "flex min-w-0 items-center justify-center px-2 py-2 text-xs font-bold text-white transition-colors cursor-pointer",
                              isActive
                                ? "bg-emerald-600 hover:bg-emerald-700"
                                : "bg-zinc-500 hover:bg-zinc-600",
                            )}
                          >
                            {isActive ? "Active" : "Inactive"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </CardContent>
          )}
        </Card>

        {/* All Existing Today Special Products Table */}
        <Card className="border-border bg-surface shadow-xs overflow-hidden">
          <CardHeader className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-bold text-foreground">
                All Today Special Products ({specials.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Select multiple products to add for {todayWeekday}, toggle
                Active/Inactive status, or edit any single product.
              </CardDescription>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search specials..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 text-sm"
              />
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {specials.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                <Sparkles className="mb-3 h-10 w-10 text-rose-500 opacity-80" />
                <h2 className="text-base font-bold text-foreground">
                  No Today Special products created yet
                </h2>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">
                  Create your first Today Special product to feature it on{" "}
                  {todayWeekday} and other days of the week.
                </p>
                <Button
                  asChild
                  className="mt-5 gap-1.5 bg-primary text-white hover:bg-primary-hover"
                >
                  <Link href="/sales/today-special/new">
                    <Plus className="h-4 w-4" />
                    Create Today Special Product
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-surface-muted">
                    <TableRow>
                      <TableHead className="w-[130px] px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Add for Today
                      </TableHead>
                      <TableHead className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Product
                      </TableHead>
                      <TableHead className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Type
                      </TableHead>
                      <TableHead className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Price
                      </TableHead>
                      <TableHead className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Scheduled Days
                      </TableHead>
                      <TableHead className="px-4 py-3 text-center text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Status
                      </TableHead>
                      <TableHead className="px-4 py-3 text-right text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSpecials.map((special) => {
                      const isSelected = selectedSet.has(String(special._id));
                      return (
                        <TableRow
                          key={special._id}
                          className={cn(
                            "transition-colors hover:bg-surface-muted",
                            isSelected && "bg-rose-50/40",
                          )}
                        >
                          <TableCell className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => toggleSelectForToday(special._id)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer",
                                isSelected
                                  ? "border-rose-500 bg-rose-600 text-white"
                                  : "border-border bg-surface text-foreground hover:bg-surface-muted",
                              )}
                            >
                              {isSelected ? (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  Added
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3.5 w-3.5" />
                                  Add
                                </>
                              )}
                            </button>
                          </TableCell>
                          <TableCell className="px-4 py-3">
                            <div className="flex flex-col">
                              <span className="font-semibold text-foreground">
                                {special.name}
                              </span>
                              {special.productCode ? (
                                <span className="text-xs text-muted-foreground">
                                  Code: {special.productCode}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="px-4 py-3">
                            <Badge variant="outline" className="text-xs">
                              {special.productType || "KITCHEN"}
                            </Badge>
                          </TableCell>
                          <TableCell className="px-4 py-3 font-bold text-foreground">
                            {getVariantPriceSummary(special)}
                          </TableCell>
                          <TableCell className="px-4 py-3">
                            {Array.isArray(special.activeDays) &&
                              special.activeDays.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {WEEK_DAYS.filter((d) =>
                                  special.activeDays.includes(d),
                                ).map((day) => (
                                  <span
                                    key={day}
                                    className={cn(
                                      "rounded px-1.5 py-0.5 text-[10px] font-bold uppercase",
                                      day === todayWeekday
                                        ? "bg-rose-100 text-rose-800"
                                        : "bg-surface-muted text-muted-foreground",
                                    )}
                                  >
                                    {day.slice(0, 3)}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Not scheduled
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleSingleStatus(special)}
                              className="cursor-pointer transition-transform hover:scale-105"
                            >
                              {special.status === "Active" ? (
                                <Badge className="border-none bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                                  Active
                                </Badge>
                              ) : (
                                <Badge className="border-none bg-surface-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-surface-muted">
                                  Inactive
                                </Badge>
                              )}
                            </button>
                          </TableCell>
                          <TableCell className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                variant="outline"
                                size="sm"
                                asChild
                                className="h-8 gap-1 px-2.5 text-xs"
                              >
                                <Link
                                  href={`/sales/today-special/${special._id}`}
                                >
                                  <Edit className="h-3.5 w-3.5" />
                                  Edit
                                </Link>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => setDeleteTarget(special)}
                                className="h-8 w-8 text-destructive hover:bg-destructive-soft hover:text-red-700"
                                aria-label={`Delete ${special.name}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>

      {/* Weekday Continuation Modal (Sunday to Saturday) */}
      <Dialog open={isDayModalOpen} onOpenChange={setIsDayModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
              <CalendarDays className="h-5 w-5 text-rose-600" />
              Continue Today Specials for Other Days?
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Select the days of the week (Sunday to Saturday) you want these{" "}
              <span className="font-bold text-foreground">
                {selectedForTodayIds.length}
              </span>{" "}
              selected special product(s) to be active. Once those days pass,
              new days will start empty until you choose specials for them.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-2.5 py-4 sm:grid-cols-4">
            {WEEK_DAYS.map((day) => {
              const active = modalDays.includes(day);
              const isToday = day === todayWeekday;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleModalDay(day)}
                  className={cn(
                    "flex flex-col items-center justify-center rounded-xl border px-3 py-3 text-center transition-all cursor-pointer",
                    active
                      ? "border-rose-600 bg-rose-50 text-rose-900 ring-2 ring-rose-500/30"
                      : "border-border bg-surface text-foreground hover:bg-surface-muted",
                  )}
                >
                  <span className="text-xs font-bold">{day}</span>
                  {isToday && (
                    <span className="mt-0.5 text-[10px] font-semibold text-rose-600">
                      Today
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsDayModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={savingSchedule}
              onClick={handleConfirmSaveSchedule}
              className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
            >
              {savingSchedule ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Save Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <DeleteDialog
        isOpen={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={confirmDeleteSpecial}
        title="Delete Today Special"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This action cannot be undone.`
            : "Are you sure you want to delete this Today Special? This action cannot be undone."
        }
      />
    </div>
  );
}
