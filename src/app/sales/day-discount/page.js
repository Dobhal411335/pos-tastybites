"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Loader2,
  Percent,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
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
import SalesNavMenuButton from "@/components/employee/SalesNavMenuButton";
import { employeeFetch } from "@/lib/employeeFetch";
import { useAuth } from "@/components/providers/AuthProvider";
import {
  DAYS_OF_WEEK,
  getTodayDayContext,
  isDayDiscountManagerRole,
} from "@/lib/orders/dayDiscount";
import { cn } from "@/lib/utils";

function createEmptyRule(dayOfWeek, targetType = "category", isActive = true) {
  return {
    localKey: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    _id: null,
    dayOfWeek,
    targetType,
    categoryId: "",
    productId: "",
    discountType: "percent",
    value: "",
    isActive,
    scheduleType: "weekly",
    monthYear: null,
    customDates: [],
  };
}

function groupRulesIntoSections(rules = []) {
  if (!Array.isArray(rules) || rules.length === 0) {
    return [];
  }

  const byDay = new Map();
  for (const r of rules) {
    const day = DAYS_OF_WEEK.includes(r.dayOfWeek) ? r.dayOfWeek : DAYS_OF_WEEK[0];
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({
      localKey: String(r._id || `${Date.now()}-${Math.random()}`),
      _id: r._id ? String(r._id) : null,
      dayOfWeek: day,
      targetType: r.targetType === "product" ? "product" : "category",
      categoryId: r.category?._id
        ? String(r.category._id)
        : r.category
          ? String(r.category)
          : "",
      productId: r.product?._id
        ? String(r.product._id)
        : r.product
          ? String(r.product)
          : "",
      discountType: r.discountType === "amount" ? "amount" : "percent",
      value: r.value != null ? String(r.value) : "",
      isActive: r.isActive !== false,
      scheduleType: r.scheduleType || "weekly",
      monthYear: r.monthYear || null,
      customDates: Array.isArray(r.customDates) ? r.customDates : [],
    });
  }

  const orderedDays = DAYS_OF_WEEK.filter((d) => byDay.has(d));
  return orderedDays.map((day) => {
    const items = byDay.get(day);
    return {
      sectionKey: `sec-${day}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dayOfWeek: day,
      isActive: items.some((it) => it.isActive !== false),
      items,
    };
  });
}

export default function DayDiscountPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const isAuthorized = isDayDiscountManagerRole(user?.role);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [sections, setSections] = useState(() => groupRulesIntoSections([]));
  const [todayContext, setTodayContext] = useState(() => getTodayDayContext());

  // Schedule modal on submit
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleType, setScheduleType] = useState("weekly");
  const [customStartDate, setCustomStartDate] = useState(
    () => getTodayDayContext().dateISO,
  );
  const [customEndDate, setCustomEndDate] = useState(
    () => getTodayDayContext().dateISO,
  );

  // Conflict Policy modal
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [conflicts, setConflicts] = useState([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, prodRes, ddRes] = await Promise.all([
        employeeFetch("/api/menu/categories?active=1"),
        employeeFetch("/api/menu/products?active=1"),
        employeeFetch("/api/sales/day-discount"),
      ]);
      const [catJson, prodJson, ddJson] = await Promise.all([
        catRes.json(),
        prodRes.json(),
        ddRes.json(),
      ]);

      if (catJson?.success) {
        setCategories(Array.isArray(catJson.data) ? catJson.data : []);
      }
      if (prodJson?.success) {
        setProducts(Array.isArray(prodJson.data) ? prodJson.data : []);
      }
      if (ddJson?.success) {
        const rules = ddJson.data?.rules || [];
        if (ddJson.data?.context) setTodayContext(ddJson.data.context);
        setSections(groupRulesIntoSections(rules));
        if (rules.length > 0 && rules[0].scheduleType) {
          setScheduleType(rules[0].scheduleType);
          if (rules[0].customStartDate) {
            setCustomStartDate(rules[0].customStartDate);
          }
          if (rules[0].customEndDate) {
            setCustomEndDate(rules[0].customEndDate);
          }
        }
      }
    } catch (err) {
      toast.error("Failed to load day discounts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && isAuthorized) {
      loadData();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, isAuthorized, loadData]);

  const usedDays = useMemo(
    () => new Set(sections.map((s) => s.dayOfWeek)),
    [sections],
  );

  const handleAddDaySection = () => {
    const todayDay = getTodayDayContext().weekday || DAYS_OF_WEEK[0];
    const nextDay = !usedDays.has(todayDay)
      ? todayDay
      : DAYS_OF_WEEK.find((d) => !usedDays.has(d)) || DAYS_OF_WEEK[0];
    setSections((prev) => [
      ...prev,
      {
        sectionKey: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dayOfWeek: nextDay,
        isActive: true,
        items: [createEmptyRule(nextDay, "category", true)],
      },
    ]);
  };

  const handleToggleSectionActive = async (sectionKey) => {
    const sec = sections.find((s) => s.sectionKey === sectionKey);
    if (!sec) return;
    const nextActive = sec.isActive === false;
    const savedIds = sec.items.filter((i) => i._id).map((i) => i._id);

    if (savedIds.length > 0) {
      try {
        await Promise.all(
          savedIds.map((id) =>
            employeeFetch("/api/sales/day-discount", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id, isActive: nextActive }),
            }),
          ),
        );
        toast.success(
          `${sec.dayOfWeek} discounts set to ${nextActive ? "Active" : "Inactive"}`,
        );
      } catch {
        toast.error("Failed to update section status");
        return;
      }
    }

    setSections((prev) =>
      prev.map((s) =>
        s.sectionKey === sectionKey
          ? {
              ...s,
              isActive: nextActive,
              items: s.items.map((it) => ({ ...it, isActive: nextActive })),
            }
          : s,
      ),
    );
  };

  const handleToggleRuleActive = async (sectionKey, localKey) => {
    const sec = sections.find((s) => s.sectionKey === sectionKey);
    const item = sec?.items.find((i) => i.localKey === localKey);
    if (!item) return;

    const nextActive = item.isActive === false;
    if (item._id) {
      try {
        const res = await employeeFetch("/api/sales/day-discount", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item._id, isActive: nextActive }),
        });
        const json = await res.json();
        if (!json?.success) {
          toast.error(json?.message || "Failed to update status");
          return;
        }
        toast.success(`Discount set to ${nextActive ? "Active" : "Inactive"}`);
      } catch {
        toast.error("Failed to update status");
        return;
      }
    }

    setSections((prev) =>
      prev.map((s) => {
        if (s.sectionKey !== sectionKey) return s;
        const nextItems = s.items.map((it) =>
          it.localKey === localKey ? { ...it, isActive: nextActive } : it,
        );
        return {
          ...s,
          isActive: nextItems.some((it) => it.isActive !== false),
          items: nextItems,
        };
      }),
    );
  };

  const handleRemoveSection = async (sectionKey) => {
    const sec = sections.find((s) => s.sectionKey === sectionKey);
    if (!sec) return;

    const savedIds = sec.items.filter((i) => i._id).map((i) => i._id);
    if (savedIds.length > 0) {
      try {
        await Promise.all(
          savedIds.map((id) =>
            employeeFetch(`/api/sales/day-discount?id=${encodeURIComponent(id)}`, {
              method: "DELETE",
            }),
          ),
        );
        toast.success(`Deleted ${sec.dayOfWeek} discounts`);
      } catch {
        toast.error("Failed to delete some saved discounts");
        return;
      }
    }

    setSections((prev) => prev.filter((s) => s.sectionKey !== sectionKey));
  };

  const handleSectionDayChange = (sectionKey, newDay) => {
    setSections((prev) =>
      prev.map((s) =>
        s.sectionKey === sectionKey
          ? {
              ...s,
              dayOfWeek: newDay,
              items: s.items.map((it) => ({ ...it, dayOfWeek: newDay })),
            }
          : s,
      ),
    );
  };

  const handleAddRuleToSection = (sectionKey) => {
    setSections((prev) =>
      prev.map((s) =>
        s.sectionKey === sectionKey
          ? {
              ...s,
              items: [...s.items, createEmptyRule(s.dayOfWeek, "category")],
            }
          : s,
      ),
    );
  };

  const handleUpdateRule = (sectionKey, localKey, patch) => {
    setSections((prev) =>
      prev.map((s) =>
        s.sectionKey === sectionKey
          ? {
              ...s,
              items: s.items.map((it) =>
                it.localKey === localKey ? { ...it, ...patch } : it,
              ),
            }
          : s,
      ),
    );
  };

  const handleRemoveRule = async (sectionKey, localKey) => {
    const sec = sections.find((s) => s.sectionKey === sectionKey);
    const item = sec?.items.find((i) => i.localKey === localKey);
    if (item?._id) {
      try {
        const res = await employeeFetch(
          `/api/sales/day-discount?id=${encodeURIComponent(item._id)}`,
          { method: "DELETE" },
        );
        const json = await res.json();
        if (!json?.success) {
          toast.error(json?.message || "Failed to delete discount");
          return;
        }
        toast.success("Discount removed");
      } catch {
        toast.error("Failed to delete discount");
        return;
      }
    }

    setSections((prev) =>
      prev.map((s) => {
        if (s.sectionKey !== sectionKey) return s;
        const remaining = s.items.filter((i) => i.localKey !== localKey);
        return {
          ...s,
          items:
            remaining.length > 0
              ? remaining
              : [createEmptyRule(s.dayOfWeek, "category")],
        };
      }),
    );
  };

  const collectValidatedRules = () => {
    const flat = [];
    for (const sec of sections) {
      for (const it of sec.items) {
        const hasTarget =
          (it.targetType === "category" && it.categoryId) ||
          (it.targetType === "product" && it.productId);
        const val = Number(it.value);

        if (!hasTarget && !it.value) continue;

        if (!hasTarget) {
          toast.error(
            `Please select a ${it.targetType} for ${sec.dayOfWeek}`,
          );
          return null;
        }
        if (!Number.isFinite(val) || val <= 0) {
          toast.error(
            `Please enter a valid positive discount value for ${sec.dayOfWeek}`,
          );
          return null;
        }
        if (it.discountType === "percent" && val > 100) {
          toast.error(
            `Percentage discount cannot exceed 100% (${sec.dayOfWeek})`,
          );
          return null;
        }

        flat.push({
          _id: it._id || undefined,
          dayOfWeek: sec.dayOfWeek,
          targetType: it.targetType,
          categoryId: it.targetType === "category" ? it.categoryId : null,
          productId: it.targetType === "product" ? it.productId : null,
          discountType: it.discountType,
          value: val,
          isActive: it.isActive !== false,
        });
      }
    }

    if (flat.length === 0) {
      toast.error("Add at least one category or product discount before saving");
      return null;
    }
    return flat;
  };

  const handleOpenSubmitModal = (e) => {
    e.preventDefault();
    const flat = collectValidatedRules();
    if (!flat) return;
    setShowScheduleModal(true);
  };

  const submitWithPolicy = async (policy, skipConflictCheck = false) => {
    const flat = collectValidatedRules();
    if (!flat) return;

    if (scheduleType === "custom") {
      if (!customStartDate || !customEndDate) {
        toast.error("Please select both start and end dates");
        return;
      }
      if (customStartDate > customEndDate) {
        toast.error("Start date cannot be after end date");
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        rules: flat,
        scheduleType,
        monthYear:
          scheduleType === "monthly" ? todayContext.monthYear : undefined,
        customStartDate: scheduleType === "custom" ? customStartDate : null,
        customEndDate: scheduleType === "custom" ? customEndDate : null,
        checkConflicts: !skipConflictCheck,
        policy,
      };

      const res = await employeeFetch("/api/sales/day-discount", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!json?.success) {
        toast.error(json?.message || "Failed to save day discounts");
        return;
      }

      if (json.data?.hasConflicts) {
        setConflicts(json.data.conflicts || []);
        setShowScheduleModal(false);
        setShowPolicyModal(true);
        return;
      }

      const savedRules = json.data?.rules || [];
      setSections(groupRulesIntoSections(savedRules));
      setShowScheduleModal(false);
      setShowPolicyModal(false);
      setConflicts([]);
      toast.success("Day discounts saved and applied");
    } catch {
      toast.error("Network error while saving day discounts");
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface-muted">
        <Loader2 className="h-8 w-8 animate-spin text-foreground" />
      </div>
    );
  }

  if (!isAuthorized) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-surface-muted p-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive-soft text-destructive">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-black text-foreground">
          Manager Terminal Access Only
        </h1>
        <p className="max-w-md text-sm font-medium text-muted-foreground">
          Day Discount configuration is restricted to Manager Terminal and Admin
          roles. Staff roles cannot modify day discounts.
        </p>
        <Button onClick={() => router.push("/sales/floor")} className="gap-2">
          <ArrowLeft className="h-4 w-4" />
          Back to Floor
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface-muted">
      {/* Top Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-surface px-4 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <SalesNavMenuButton />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => router.push("/sales/floor")}
            className="gap-1.5 font-bold"
          >
            <ArrowLeft className="h-4 w-4" />
            Floor
          </Button>
          <div>
            <h1 className="text-lg font-black text-foreground flex items-center gap-2">
              <Percent className="h-5 w-5 text-emerald-600" />
              Day Discount
            </h1>
            <p className="text-xs font-semibold text-muted-foreground">
              Today is <span className="text-foreground">{todayContext.weekday}</span> ({todayContext.dateISO}) — active discounts apply automatically for the whole day.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadData}
            className="gap-1.5 font-bold"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button
            type="button"
            onClick={handleAddDaySection}
            className="gap-1.5 bg-secondary text-white hover:bg-secondary-hover font-bold"
          >
            <Plus className="h-4 w-4" />
            Add Day Section
          </Button>
        </div>
      </header>

      {/* Main Form */}
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 sm:p-6">
        <form onSubmit={handleOpenSubmitModal} className="space-y-5">
          {sections.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-surface px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 mb-3">
                <Percent className="h-6 w-6" />
              </div>
              <h2 className="text-base font-black text-foreground">
                No Day Discount Sections Added
              </h2>
              <p className="mt-1 max-w-md text-xs font-semibold text-muted-foreground">
                Click &ldquo;Add Day Section&rdquo; to configure category or product discounts for any weekday.
              </p>
              <Button
                type="button"
                onClick={handleAddDaySection}
                className="mt-4 gap-1.5 bg-secondary text-white hover:bg-secondary-hover font-bold"
              >
                <Plus className="h-4 w-4" />
                Add Day Section
              </Button>
            </div>
          ) : null}

          {sections.map((section, secIdx) => (
            <section
              key={section.sectionKey}
              className={cn(
                "overflow-hidden rounded-2xl border bg-surface shadow-xs transition-opacity",
                section.isActive === false
                  ? "border-border opacity-75"
                  : "border-border",
              )}
            >
              {/* Sub-section header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-xs font-black text-white">
                    {secIdx + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                      Day:
                    </label>
                    <Select
                      value={section.dayOfWeek}
                      onValueChange={(val) =>
                        handleSectionDayChange(section.sectionKey, val)
                      }
                    >
                      <SelectTrigger className="w-[150px] bg-surface font-bold text-foreground border-border">
                        <SelectValue placeholder="Select day" />
                      </SelectTrigger>
                      <SelectContent>
                        {DAYS_OF_WEEK.map((d) => (
                          <SelectItem key={d} value={d}>
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {section.dayOfWeek === todayContext.weekday &&
                  section.isActive !== false ? (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                      Active Today
                    </span>
                  ) : null}
                  {section.isActive === false ? (
                    <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-extrabold text-foreground">
                      Inactive
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleSectionActive(section.sectionKey)}
                    className={cn(
                      "font-bold",
                      section.isActive === false
                        ? "border-border bg-surface-muted text-foreground hover:bg-surface-muted"
                        : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
                    )}
                  >
                    {section.isActive === false ? "Inactive" : "Active"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleAddRuleToSection(section.sectionKey)}
                    className="gap-1.5 border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-bold"
                    title="Add another category or product discount for this day"
                  >
                    <Plus className="h-4 w-4" />
                    Add More on {section.dayOfWeek}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleRemoveSection(section.sectionKey)}
                    className="gap-1.5 border-destructive/35 bg-destructive-soft text-destructive hover:bg-destructive-soft hover:text-red-700 font-bold"
                    title="Delete day section"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </Button>
                </div>
              </div>

              {/* Rules inside this day */}
              <div className="divide-y divide-border p-4 space-y-4">
                {section.items.map((item, itemIdx) => (
                  <div
                    key={item.localKey}
                    className={cn(
                      "rounded-xl border border-border bg-surface-muted p-4",
                      itemIdx > 0 && "mt-4",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      {/* 2 Tabs: Select by Category | Select by Product */}
                      <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateRule(section.sectionKey, item.localKey, {
                              targetType: "category",
                              productId: "",
                            })
                          }
                          className={cn(
                            "rounded-md px-3 py-1.5 text-xs font-extrabold transition-colors",
                            item.targetType === "category"
                              ? "bg-emerald-600 text-white"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          Select by Category
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateRule(section.sectionKey, item.localKey, {
                              targetType: "product",
                              categoryId: "",
                            })
                          }
                          className={cn(
                            "rounded-md px-3 py-1.5 text-xs font-extrabold transition-colors",
                            item.targetType === "product"
                              ? "bg-emerald-600 text-white"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          Select by Product
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            handleToggleRuleActive(
                              section.sectionKey,
                              item.localKey,
                            )
                          }
                          className={cn(
                            "h-7 px-2.5 text-[11px] font-bold",
                            item.isActive === false
                              ? "border-border bg-surface-muted text-foreground hover:bg-surface-muted"
                              : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
                          )}
                        >
                          {item.isActive === false ? "Inactive" : "Active"}
                        </Button>
                        {item._id ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-secondary-soft px-2 py-0.5 text-[11px] font-bold text-sky-800">
                            <CheckCircle2 className="h-3 w-3" />
                            Saved ({item.scheduleType})
                          </span>
                        ) : (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            Unsaved
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleRemoveRule(section.sectionKey, item.localKey)
                          }
                          className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive-soft hover:text-red-600"
                          title="Remove this discount row"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      {/* Target selector */}
                      <div className="sm:col-span-6">
                        <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                          {item.targetType === "category"
                            ? "Select Category (applies to whole category)"
                            : "Select Product"}
                        </label>
                        {item.targetType === "category" ? (
                          <Select
                            value={item.categoryId || undefined}
                            onValueChange={(val) =>
                              handleUpdateRule(
                                section.sectionKey,
                                item.localKey,
                                { categoryId: val },
                              )
                            }
                          >
                            <SelectTrigger className="w-full bg-surface font-semibold text-foreground border-border">
                              <SelectValue placeholder="-- Choose Category --" />
                            </SelectTrigger>
                            <SelectContent>
                              {categories.map((cat) => (
                                <SelectItem
                                  key={cat._id}
                                  value={String(cat._id)}
                                >
                                  {cat.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Select
                            value={item.productId || undefined}
                            onValueChange={(val) =>
                              handleUpdateRule(
                                section.sectionKey,
                                item.localKey,
                                { productId: val },
                              )
                            }
                          >
                            <SelectTrigger className="w-full bg-surface font-semibold text-foreground border-border">
                              <SelectValue placeholder="-- Choose Product --" />
                            </SelectTrigger>
                            <SelectContent>
                              {products.map((prod) => (
                                <SelectItem
                                  key={prod._id}
                                  value={String(prod._id)}
                                >
                                  {prod.productCode
                                    ? `[${prod.productCode}] `
                                    : ""}
                                  {prod.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>

                      {/* Discount Type */}
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                          Discount By
                        </label>
                        <Select
                          value={item.discountType}
                          onValueChange={(val) =>
                            handleUpdateRule(section.sectionKey, item.localKey, {
                              discountType: val,
                            })
                          }
                        >
                          <SelectTrigger className="w-full bg-surface font-semibold text-foreground border-border">
                            <SelectValue placeholder="Discount type" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="percent">
                              Percentage (%)
                            </SelectItem>
                            <SelectItem value="amount">
                              Price Off ($)
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Discount Value */}
                      <div className="sm:col-span-3">
                        <label className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                          {item.discountType === "percent"
                            ? "Discount %"
                            : "Amount Off ($)"}
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={item.discountType === "percent" ? "100" : undefined}
                          placeholder={
                            item.discountType === "percent" ? "e.g. 20" : "e.g. 2.50"
                          }
                          value={item.value}
                          onChange={(e) =>
                            handleUpdateRule(section.sectionKey, item.localKey, {
                              value: e.target.value,
                            })
                          }
                          className="bg-surface font-bold"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}

          {/* Sticky Footer Submit */}
          {sections.length > 0 ? (
            <div className="sticky bottom-4 flex items-center justify-between rounded-2xl border border-border bg-surface px-5 py-3.5 shadow-lg">
              <p className="text-xs font-semibold text-muted-foreground">
                Saved discounts appear directly in this form and update in-place.
              </p>
              <Button
                type="submit"
                disabled={saving}
                className="gap-2 bg-emerald-600 px-6 text-white hover:bg-emerald-700 font-extrabold"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Day Discounts
              </Button>
            </div>
          ) : null}
        </form>
      </main>

      {/* Schedule Duration Modal */}
      <Dialog open={showScheduleModal} onOpenChange={setShowScheduleModal}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-black">
              <CalendarDays className="h-5 w-5 text-emerald-600" />
              Apply Discount Schedule
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-sm font-medium text-muted-foreground">
              Choose how long these day discounts should apply:
            </p>

            <div className="grid gap-2.5">
              {[
                {
                  id: "weekly",
                  title: "For Whole Week (Weekly Recurring)",
                  desc: "Repeats automatically every week on the selected weekday(s).",
                },
                {
                  id: "monthly",
                  title: `For Whole Month (${todayContext.monthYear})`,
                  desc: "Applies on the selected weekday(s) for the current calendar month.",
                },
                {
                  id: "custom",
                  title: "For Custom Days / Dates",
                  desc: "Applies only on specific calendar dates you choose below.",
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScheduleType(opt.id)}
                  className={cn(
                    "flex flex-col items-start rounded-xl border-2 p-3 text-left transition-colors",
                    scheduleType === opt.id
                      ? "border-emerald-600 bg-emerald-50/70"
                      : "border-border hover:border-border",
                  )}
                >
                  <span className="text-sm font-extrabold text-foreground">
                    {opt.title}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {opt.desc}
                  </span>
                </button>
              ))}
            </div>

            {scheduleType === "custom" && (
              <div className="rounded-xl border border-border bg-surface-muted p-3 space-y-2.5">
                <label className="block text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  Select Date Range
                </label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                      Start Date
                    </label>
                    <Input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      className="bg-surface font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-muted-foreground">
                      End Date
                    </label>
                    <Input
                      type="date"
                      value={customEndDate}
                      min={customStartDate || undefined}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className="bg-surface font-semibold"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowScheduleModal(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => submitWithPolicy("apply_new", false)}
              className="bg-emerald-600 text-white hover:bg-emerald-700 font-bold"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : null}
              Continue & Check Conflicts
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
 
      {/* Discount Policy & Update Rules Modal */}
      <Dialog open={showPolicyModal} onOpenChange={setShowPolicyModal}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-black">
              <Tag className="h-5 w-5 text-primary" />
              Discount Policy & Update Rules
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <p className="text-sm font-semibold text-foreground">
              Some selected products or categories already have an active discount.
              Choose how you want to proceed:
            </p>

            <div className="max-h-40 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-1.5">
              {conflicts.map((c, idx) => (
                <div key={idx} className="text-xs font-semibold text-amber-950">
                  <span className="font-black">
                    {c.dayOfWeek} — {c.targetLabel}:
                  </span>{" "}
                  {c.items
                    .map((it) =>
                      it.kind === "product_coupon"
                        ? `${it.targetName} has Coupon (${it.couponCode}: ${it.value}${it.discountType === "percent" ? "%" : "$"})`
                        : `Existing Day Discount (${it.value}${it.discountType === "percent" ? "%" : "$"})`,
                    )
                    .join("; ")}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {/* Policy 1 */}
              <button
                type="button"
                disabled={saving}
                onClick={() => submitWithPolicy("keep_existing", true)}
                className="flex flex-col justify-between rounded-xl border-2 border-sky-200 bg-sky-50/70 p-3.5 text-left transition-colors hover:border-sky-400"
              >
                <div>
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-xs font-black text-white mb-2">
                    1
                  </span>
                  <h3 className="text-sm font-black text-sky-950">
                    Keep Existing Discount
                  </h3>
                  <p className="mt-1 text-xs font-medium text-sky-800">
                    No new discount will be applied to conflicting items. Existing
                    discounts are kept as-is.
                  </p>
                </div>
                <span className="mt-3 text-xs font-extrabold text-secondary">
                  Apply Non-Conflicting Only →
                </span>
              </button>

              {/* Policy 2 */}
              <button
                type="button"
                disabled={saving}
                onClick={() => submitWithPolicy("apply_new", true)}
                className="flex flex-col justify-between rounded-xl border-2 border-emerald-200 bg-emerald-50/70 p-3.5 text-left transition-colors hover:border-emerald-400"
              >
                <div>
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-xs font-black text-white mb-2">
                    2
                  </span>
                  <h3 className="text-sm font-black text-emerald-950">
                    Apply New Discount
                  </h3>
                  <p className="mt-1 text-xs font-medium text-emerald-800">
                    Apply new day discount on your selected schedule ({scheduleType})
                    alongside existing records.
                  </p>
                </div>
                <span className="mt-3 text-xs font-extrabold text-emerald-700">
                  Apply New ({scheduleType}) →
                </span>
              </button>

              {/* Policy 3 */}
              <button
                type="button"
                disabled={saving}
                onClick={() => submitWithPolicy("remove_previous", true)}
                className="flex flex-col justify-between rounded-xl border-2 border-primary/35 bg-primary-soft p-3.5 text-left transition-colors hover:border-primary/60"
              >
                <div>
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-black text-white mb-2">
                    3
                  </span>
                  <h3 className="text-sm font-black text-foreground">
                    Remove Previous & Apply New
                  </h3>
                  <p className="mt-1 text-xs font-medium text-primary">
                    Previous conflicting discounts will be removed/deactivated and
                    the new discount will be applied.
                  </p>
                </div>
                <span className="mt-3 text-xs font-extrabold text-primary">
                  Replace Old Discounts →
                </span>
              </button>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPolicyModal(false)}
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
