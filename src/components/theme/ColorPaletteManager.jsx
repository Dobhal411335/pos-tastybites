"use client";

import React, { useEffect, useState } from "react";
import { Check, Loader2, Palette, RotateCcw, Save, Plus, ShoppingBag, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  COLOR_PALETTE_PRESETS,
  DEFAULT_COLOR_PALETTE,
  isValidHexColor,
  sanitizePalette,
} from "@/lib/theme/colorPalette";
import { employeeFetch } from "@/lib/employeeFetch";
import { useTheme } from "@/components/providers/ThemeProvider";

const TOKEN_GROUPS = [
  {
    title: "Primary Button",
    description: "Main CTA buttons (Save, Place Order, Pay Now, Confirm).",
    fields: [
      { key: "primary", label: "Background", hint: "Default fill color." },
      { key: "primaryForeground", label: "Text Color", hint: "Label and icon color." },
      { key: "primaryBorder", label: "Border Color", hint: "Outline around primary button." },
      { key: "primaryHover", label: "Hover Color", hint: "Background on hover." },
    ],
  },
  {
    title: "Secondary Button",
    description: "Secondary actions, POS price buttons, and dark neutral CTAs.",
    fields: [
      { key: "secondary", label: "Background", hint: "Default fill color." },
      { key: "secondaryForeground", label: "Text Color", hint: "Label and icon color." },
      { key: "secondaryBorder", label: "Border Color", hint: "Outline around secondary button." },
      { key: "secondaryHover", label: "Hover Color", hint: "Background on hover." },
    ],
  },
  {
    title: "Destructive / Danger Button",
    description: "Logout, Delete, Clear All, Remove, and Options buttons.",
    fields: [
      { key: "destructive", label: "Background", hint: "Default fill color." },
      { key: "destructiveForeground", label: "Text Color", hint: "Label and icon color." },
      { key: "destructiveBorder", label: "Border Color", hint: "Outline around danger button." },
      { key: "destructiveHover", label: "Hover Color", hint: "Background on hover." },
    ],
  },
  {
    title: "Outline / Neutral Button",
    description: "Back, Cancel, View, Edit, and secondary navigation buttons.",
    fields: [
      { key: "outlineBg", label: "Background", hint: "Default fill color." },
      { key: "outlineForeground", label: "Text Color", hint: "Label and icon color." },
      { key: "outlineBorder", label: "Border Color", hint: "Outline around neutral button." },
      { key: "outlineHover", label: "Hover Color", hint: "Background on hover." },
    ],
  },
  {
    title: "Success Button & Status",
    description: "Pay / Complete actions, Active badges, and Paid indicators.",
    fields: [
      { key: "success", label: "Background", hint: "Default fill & active status color." },
      { key: "successForeground", label: "Text Color", hint: "Label and icon color." },
      { key: "successBorder", label: "Border Color", hint: "Outline around success button." },
      { key: "successHover", label: "Hover Color", hint: "Background on hover." },
      { key: "warning", label: "Warning / Pending", hint: "Pending states and attention badges." },
    ],
  },
  {
    title: "Backgrounds & Surfaces",
    description: "Clean white & gray software base across Admin and Sales.",
    fields: [
      {
        key: "background",
        label: "Page Background",
        hint: "Main app canvas behind cards and forms.",
      },
      {
        key: "surface",
        label: "Card & Form Surface",
        hint: "Cards, modals, tables, and form containers.",
      },
      {
        key: "surfaceMuted",
        label: "Muted Surface",
        hint: "Table headers, subtle pills, and inactive chips.",
      },
      {
        key: "headerBg",
        label: "Header Background",
        hint: "Top navigation bar background.",
      },
      {
        key: "sidebarBg",
        label: "Sidebar Background",
        hint: "Left module sidebar surface.",
      },
    ],
  },
  {
    title: "Text & Borders",
    description: "Readability and structural separation.",
    fields: [
      {
        key: "foreground",
        label: "Primary Body Text",
        hint: "Headings, table values, and readable labels.",
      },
      {
        key: "mutedForeground",
        label: "Muted / Secondary Text",
        hint: "Subtitles, helper hints, and timestamps.",
      },
      {
        key: "border",
        label: "Borders & Dividers",
        hint: "Card outlines, table rules, and input borders.",
      },
    ],
  },
];

const ALL_FIELDS = TOKEN_GROUPS.flatMap((group) => group.fields);

export default function ColorPaletteManager({ mode = "admin" }) {
  const { applyAndSetTheme } = useTheme();
  const [values, setValues] = useState(DEFAULT_COLOR_PALETTE);
  const [selectedPresetId, setSelectedPresetId] = useState("tasty-bites-classic");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetcher = mode === "sales" ? employeeFetch : fetch;

  useEffect(() => {
    let active = true;
    fetcher("/api/theme", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json?.success && json?.data?.palette) {
          const clean = sanitizePalette(json.data.palette);
          setValues(clean);
          setSelectedPresetId(json.data.presetId || "custom");
        }
      })
      .catch(() => {
        if (active) toast.error("Failed to load color palette");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetcher]);

  const updateColor = (key, next) => {
    setSelectedPresetId("custom");
    setValues((prev) => ({ ...prev, [key]: next }));
  };

  const applyPreset = (preset) => {
    setSelectedPresetId(preset.id);
    setValues(sanitizePalette(preset.palette));
  };

  const handleReset = () => {
    setSelectedPresetId("tasty-bites-classic");
    setValues({ ...DEFAULT_COLOR_PALETTE });
    toast.success("Reset to Tasty Bites default palette (click Save Palette to apply)");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    for (const field of ALL_FIELDS) {
      if (!isValidHexColor(values[field.key])) {
        toast.error(`Invalid hex color for ${field.label}. Use format #RRGGBB.`);
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetcher("/api/theme", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          presetId: selectedPresetId,
          palette: sanitizePalette(values),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        toast.error(json?.message || "Failed to save color palette");
        return;
      }
      const savedPalette = sanitizePalette(json.data.palette);
      setValues(savedPalette);
      setSelectedPresetId(json.data.presetId || selectedPresetId);
      if (mode === "sales") {
        applyAndSetTheme(savedPalette, json.data.presetId || selectedPresetId);
      }
      toast.success("Color palette saved! Sales POS colors are now updated.");
    } catch {
      toast.error("Failed to save color palette");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        <span className="text-sm font-medium">Loading color palette...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
            <Palette className="h-6 w-6 text-primary" />
            Color Palette
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Customize Sales POS colors (buttons, surfaces, backgrounds, status,
            and borders) without affecting the Admin panel.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleReset}
            className="border-border bg-surface text-foreground hover:bg-surface-muted"
          >
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Reset Defaults
          </Button>
          <Button
            type="submit"
            disabled={saving}
            className="bg-primary text-primary-foreground hover:bg-primary-hover"
          >
            {saving ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-1.5 h-4 w-4" />
            )}
            Save Palette
          </Button>
        </div>
      </div>

      {/* PRESET PALETTES */}
      <Card className="border-border bg-surface">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between text-base text-foreground">
            <span>Quick Preset Themes</span>
            <span className="text-xs font-medium text-muted-foreground">
              {COLOR_PALETTE_PRESETS.length} presets
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid max-h-[460px] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {COLOR_PALETTE_PRESETS.map((preset) => {
              const isSelected =
                selectedPresetId === preset.id ||
                (preset.palette.primary.toLowerCase() === values.primary.toLowerCase() &&
                  preset.palette.secondary.toLowerCase() === values.secondary.toLowerCase() &&
                  preset.palette.background.toLowerCase() === values.background.toLowerCase());
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className={`flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? "border-primary bg-surface-muted/60 ring-1 ring-primary"
                      : "border-border bg-surface hover:border-primary/60"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {preset.name}
                    </span>
                    {isSelected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </div>
                  <p className="text-xs leading-snug text-muted-foreground">
                    {preset.description}
                  </p>
                  <div className="flex items-center gap-1.5 pt-1">
                    {[
                      preset.palette.primary,
                      preset.palette.secondary,
                      preset.palette.destructive,
                      preset.palette.success,
                      preset.palette.background,
                      preset.palette.foreground,
                    ].map((hex, i) => (
                      <span
                        key={`${preset.id}-${i}`}
                        className="h-5 w-5 rounded-md border border-black/10"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* ACTIVE COLOUR GRID */}
      <Card className="border-border bg-surface">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-foreground">
            Active Colour Grid
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
            {ALL_FIELDS.map((field) => (
              <div
                key={field.key}
                className="overflow-hidden rounded-lg border border-border bg-surface"
              >
                <div
                  className="h-12 w-full border-b border-border"
                  style={{ backgroundColor: values[field.key] }}
                />
                <div className="p-2">
                  <p className="truncate text-xs font-medium text-foreground">
                    {field.label}
                  </p>
                  <p className="font-mono text-[11px] uppercase text-muted-foreground">
                    {values[field.key]}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* FORM INPUTS */}
        <div className="space-y-6 lg:col-span-7">
          {TOKEN_GROUPS.map((group) => (
            <Card key={group.title} className="border-border bg-surface">
              <CardHeader className="pb-3">
                <CardTitle className="text-base text-foreground">
                  {group.title}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {group.description}
                </p>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {group.fields.map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <Label
                      htmlFor={`color-${field.key}`}
                      className="text-foreground"
                    >
                      {field.label}
                    </Label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`color-${field.key}`}
                        type="color"
                        value={
                          isValidHexColor(values[field.key])
                            ? values[field.key]
                            : "#000000"
                        }
                        onChange={(e) => updateColor(field.key, e.target.value)}
                        className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-border bg-transparent p-0.5"
                      />
                      <Input
                        value={values[field.key]}
                        onChange={(e) => updateColor(field.key, e.target.value)}
                        placeholder="#e06d26"
                        className="border-border bg-surface font-mono uppercase text-foreground"
                        maxLength={7}
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {field.hint}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>

        {/* LIVE DEMO SCREEN PREVIEW */}
        <div className="lg:col-span-5">
          <Card className="sticky top-6 border-border bg-surface">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-foreground">
                Live Admin &amp; POS Preview
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Mini Admin Screen Preview */}
              <div
                className="overflow-hidden rounded-xl border"
                style={{
                  backgroundColor: values.background,
                  borderColor: values.border,
                }}
              >
                {/* Mini Header */}
                <div
                  className="flex items-center justify-between border-b px-3.5 py-2.5"
                  style={{
                    backgroundColor: values.headerBg,
                    borderColor: values.border,
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold"
                      style={{
                        backgroundColor: values.primary,
                        color: values.primaryForeground,
                      }}
                    >
                      TB
                    </span>
                    <span
                      className="text-xs font-bold"
                      style={{ color: values.foreground }}
                    >
                      Menu Products
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold"
                      style={{
                        backgroundColor: values.destructive,
                        color: values.destructiveForeground,
                      }}
                    >
                      <LogOut className="h-3 w-3" />
                      Logout
                    </span>
                  </div>
                </div>

                {/* Mini Table Surface */}
                <div className="p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p
                        className="text-sm font-bold"
                        style={{ color: values.foreground }}
                      >
                        Menu Products
                      </p>
                      <p
                        className="text-[10px]"
                        style={{ color: values.mutedForeground }}
                      >
                        Manage menu items and prices
                      </p>
                    </div>
                    <span
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold shadow-sm"
                      style={{
                        backgroundColor: values.primary,
                        color: values.primaryForeground,
                      }}
                    >
                      <Plus className="h-3 w-3" />
                      Add Product
                    </span>
                  </div>

                  <div
                    className="overflow-hidden rounded-lg border"
                    style={{
                      backgroundColor: values.surface,
                      borderColor: values.border,
                    }}
                  >
                    <div
                      className="flex justify-between px-3 py-1.5 text-[10px] font-semibold uppercase"
                      style={{
                        backgroundColor: values.surfaceMuted,
                        color: values.mutedForeground,
                      }}
                    >
                      <span>Product</span>
                      <span>Status</span>
                    </div>
                    {[
                      { name: "Hungry Man", cat: "BREAKFAST • A1", active: true },
                      { name: "Big Bite", cat: "BREAKFAST • A2", active: false },
                    ].map((row) => (
                      <div
                        key={row.name}
                        className="flex items-center justify-between border-t px-3 py-2"
                        style={{ borderColor: values.border }}
                      >
                        <div>
                          <p
                            className="text-xs font-semibold"
                            style={{ color: values.foreground }}
                          >
                            {row.name}
                          </p>
                          <p
                            className="text-[10px]"
                            style={{ color: values.mutedForeground }}
                          >
                            {row.cat}
                          </p>
                        </div>
                        <span
                          className="rounded px-2 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: row.active
                              ? `${values.success}1f`
                              : `${values.warning}1f`,
                            color: row.active ? values.success : values.warning,
                          }}
                        >
                          {row.active ? "Active" : "Pending"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Mini POS Product Card & Checkout Preview */}
              <div
                className="rounded-xl border p-3.5 space-y-3"
                style={{
                  backgroundColor: values.background,
                  borderColor: values.border,
                }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="flex items-center gap-1.5 text-xs font-bold"
                    style={{ color: values.foreground }}
                  >
                    <ShoppingBag className="h-3.5 w-3.5" style={{ color: values.primary }} />
                    POS Order Preview
                  </span>
                  <span
                    className="text-[10px] font-semibold"
                    style={{ color: values.destructive }}
                  >
                    Clear All
                  </span>
                </div>

                <div
                  className="overflow-hidden rounded-lg border"
                  style={{
                    backgroundColor: values.surface,
                    borderColor: values.border,
                  }}
                >
                  <div className="flex items-center gap-2 p-2.5">
                    <span
                      className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: values.primary,
                        color: values.primaryForeground,
                      }}
                    >
                      A1
                    </span>
                    <span
                      className="text-xs font-bold"
                      style={{ color: values.foreground }}
                    >
                      Hungry Man
                    </span>
                  </div>
                  <div className="grid grid-cols-2">
                    <div
                      className="py-2 text-center text-xs font-bold"
                      style={{
                        backgroundColor: values.secondary,
                        color: values.secondaryForeground,
                      }}
                    >
                      $18.64
                    </div>
                    <div
                      className="py-2 text-center text-xs font-bold"
                      style={{
                        backgroundColor: values.destructive,
                        color: values.destructiveForeground,
                      }}
                    >
                      Options
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div
                    className="rounded-lg border py-2 text-center text-[11px] font-semibold"
                    style={{
                      backgroundColor: values.secondary,
                      color: values.secondaryForeground,
                      borderColor: values.secondaryBorder,
                    }}
                  >
                    Kitchen / KOT
                  </div>
                  <div
                    className="rounded-lg border py-2 text-center text-[11px] font-semibold"
                    style={{
                      backgroundColor: values.primary,
                      color: values.primaryForeground,
                      borderColor: values.primaryBorder,
                    }}
                  >
                    Pay Now
                  </div>
                </div>

                {/* All Button Variants Preview */}
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    {
                      label: "Primary",
                      bg: values.primary,
                      fg: values.primaryForeground,
                      bd: values.primaryBorder,
                    },
                    {
                      label: "Secondary",
                      bg: values.secondary,
                      fg: values.secondaryForeground,
                      bd: values.secondaryBorder,
                    },
                    {
                      label: "Outline",
                      bg: values.outlineBg,
                      fg: values.outlineForeground,
                      bd: values.outlineBorder,
                    },
                    {
                      label: "Danger",
                      bg: values.destructive,
                      fg: values.destructiveForeground,
                      bd: values.destructiveBorder,
                    },
                    {
                      label: "Success",
                      bg: values.success,
                      fg: values.successForeground,
                      bd: values.successBorder,
                    },
                  ].map((btn) => (
                    <span
                      key={btn.label}
                      className="rounded-md border px-2.5 py-1 text-[10px] font-semibold"
                      style={{
                        backgroundColor: btn.bg,
                        color: btn.fg,
                        borderColor: btn.bd,
                      }}
                    >
                      {btn.label}
                    </span>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
