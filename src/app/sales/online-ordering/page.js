"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  PauseCircle,
  Save,
  ShieldAlert,
  ShoppingBag,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthProvider";
import { canManageOnlineOrdering } from "@/utils/floorRoles";
import { employeeFetch } from "@/lib/employeeFetch";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export default function SalesOnlineOrderingPage() {
  const { user } = useAuth();
  const role = user?.role || "";
  const allowed = canManageOnlineOrdering(role);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [message, setMessage] = useState("");
  const [restaurantName, setRestaurantName] = useState("");

  useEffect(() => {
    if (!allowed) {
      setLoading(false);
      return;
    }

    let active = true;
    employeeFetch("/api/web/online-ordering", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json?.success && json.data) {
          setEnabled(json.data.onlineOrderingEnabled !== false);
          setMessage(String(json.data.onlineOrderingMessage || ""));
          setRestaurantName(String(json.data.restaurantName || ""));
        } else {
          toast.error(json?.message || "Failed to load online ordering settings");
        }
      })
      .catch(() => {
        if (active) toast.error("Failed to load online ordering settings");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [allowed]);

  if (!allowed) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive-soft text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Access Restricted</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Only Managers and Master Terminal accounts can enable or pause
            online ordering.
          </p>
          <Button
            asChild
            className="mt-6 bg-primary text-primary-foreground hover:bg-primary-hover"
          >
            <Link href="/floor">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to Floor
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const handleSave = async (nextEnabled = enabled, nextMessage = message) => {
    setSaving(true);
    try {
      const res = await employeeFetch("/api/web/online-ordering", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          onlineOrderingEnabled: Boolean(nextEnabled),
          onlineOrderingMessage: String(nextMessage || "").trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json?.success) {
        setEnabled(json.data.onlineOrderingEnabled !== false);
        setMessage(String(json.data.onlineOrderingMessage || ""));
        toast.success(
          json.data.onlineOrderingEnabled !== false
            ? "Online ordering is now enabled"
            : "Online ordering is now paused"
        );
      } else {
        toast.error(json?.message || "Failed to update online ordering settings");
      }
    } catch {
      toast.error("Failed to update online ordering settings");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = (checked) => {
    setEnabled(checked);
    handleSave(checked, message);
  };

  return (
    <div className="min-h-full bg-background px-4 pb-12 pt-16 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              <ShoppingBag className="h-7 w-7 text-foreground" />
              Online Ordering
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Control whether customers can browse and place online orders
              {restaurantName ? ` on ${restaurantName}` : ""}.
            </p>
          </div>
          <Button asChild variant="outline" className="gap-2 self-start sm:self-auto">
            <Link href="/" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-4 w-4" />
              View Live Site
            </Link>
          </Button>
        </div>

        {loading ? (
          <Card className="border-border bg-surface">
            <CardContent className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span>Loading online ordering settings...</span>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="border-border bg-surface shadow-sm lg:col-span-8">
              <CardHeader className="border-b border-border">
                <CardTitle className="text-lg font-bold text-foreground">
                  Ordering Availability
                </CardTitle>
                <CardDescription>
                  When paused, all landing and ordering pages display the
                  temporary unavailable screen, and online order submissions are
                  blocked.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6 p-6">
                <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface-muted/60 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    {enabled ? (
                      <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
                    ) : (
                      <PauseCircle className="mt-0.5 h-6 w-6 shrink-0 text-amber-600" />
                    )}
                    <div>
                      <p className="text-base font-bold text-foreground">
                        {enabled
                          ? "Online Ordering is Enabled"
                          : "Online Ordering is Paused"}
                      </p>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {enabled
                          ? "Customers can browse the menu, customize items, and submit pickup orders."
                          : "Customers see the paused notice with your phone number, address, and opening hours."}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {saving && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                    <Switch
                      checked={enabled}
                      disabled={saving}
                      onCheckedChange={handleToggle}
                      aria-label="Toggle online ordering"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label
                    htmlFor="sales-ordering-paused-message"
                    className="text-sm font-semibold text-foreground"
                  >
                    Custom Paused Message (Optional)
                  </Label>
                  <Textarea
                    id="sales-ordering-paused-message"
                    rows={4}
                    maxLength={500}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="We're sorry for the inconvenience! We're currently not accepting online orders. Our team is working hard to serve you the best food and experience."
                    className="resize-none border-border bg-surface"
                  />
                  <p className="text-xs text-muted-foreground">
                    Leave blank to show the default friendly message. ({message.length}/500)
                  </p>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave(enabled, message)}
                    className="gap-2 bg-primary text-primary-foreground hover:bg-primary-hover"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Save Settings
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-surface shadow-sm lg:col-span-4">
              <CardHeader className="border-b border-border">
                <CardTitle className="text-base font-bold text-foreground">
                  Current Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-6">
                <div
                  className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider ${
                    enabled
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      enabled ? "bg-emerald-500" : "animate-pulse bg-amber-500"
                    }`}
                  />
                  {enabled ? "Live" : "Paused"}
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Changes take effect immediately across the home page, menu,
                  checkout, and order routes.
                </p>
                <Button asChild variant="outline" className="w-full gap-2">
                  <Link
                    href="https://online.tastybitesrestaurant.com/online-ordering-unavailable"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Preview Paused Screen
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
