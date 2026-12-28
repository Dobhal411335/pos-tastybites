"use client";

import React, { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import {
  KeyRound,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  History,
  X,
  User,
  ReceiptText,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function formatDateTime(value) {
  if (!value) return "—";
  try {
    return format(new Date(value), "MMM d, yyyy · h:mm a");
  } catch {
    return "—";
  }
}

function money(val) {
  return `$${(Number(val) || 0).toFixed(2)}`;
}

export default function AdminWaivePasswordPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeRecord, setActiveRecord] = useState(null);
  const [history, setHistory] = useState([]);
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(true);
  const [showActivePassword, setShowActivePassword] = useState(true);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [selectedLog, setSelectedLog] = useState(null);

  const loadPasswords = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/admin/waive-passwords", {
        credentials: "include",
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setActiveRecord(json.data?.active || null);
        setHistory(Array.isArray(json.data?.history) ? json.data.history : []);
      } else {
        toast.error(json.message || "Failed to load waive off passwords");
      }
    } catch {
      toast.error("Network error while loading waive off passwords");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPasswords();
  }, [loadPasswords]);

  const handleSave = async (e) => {
    e.preventDefault();
    const trimmed = newPassword.trim();
    if (!trimmed) {
      toast.error("Please enter a waive off password.");
      return;
    }
    if (trimmed.length < 3) {
      toast.error("Password must be at least 3 characters.");
      return;
    }

    try {
      setSaving(true);
      const res = await fetch("/api/admin/waive-passwords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ password: trimmed }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success("Waive off password updated.");
        setNewPassword("");
        await loadPasswords();
      } else {
        toast.error(json.message || "Failed to update password");
      }
    } catch {
      toast.error("Network error while saving password");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <KeyRound className="h-7 w-7 text-primary" />
          Waive Off Password
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage the password required to waive off unpaid bills on POS and review
          complete usage logs.
        </p>
      </div>

      {/* Mini form + Active Password summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-border bg-surface p-6 shadow-sm space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-foreground">
              {activeRecord ? "Update Waive Off Password" : "Set Waive Off Password"}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Saving a new password automatically moves the previous one into the
              history table below. Matching is case-insensitive.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="waive-password-input">
              New Password <span className="text-destructive">*</span>
            </Label>
            <div className="relative">
              <Input
                id="waive-password-input"
                type={showNewPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="e.g. WAIVE2026"
                autoComplete="off"
                className="pr-10 font-mono text-sm"
                disabled={saving}
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={showNewPassword ? "Hide password" : "Show password"}
              >
                {showNewPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={saving || !newPassword.trim()}
            className="h-10 px-5 font-bold bg-primary text-primary-foreground hover:bg-primary-hover"
          >
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : activeRecord ? (
              "Update Password"
            ) : (
              "Save Password"
            )}
          </Button>
        </form>

        <div className="rounded-xl border border-border bg-surface p-6 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                Current Active Password
              </h2>
              {activeRecord && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  Active
                </span>
              )}
            </div>

            {loading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading...
              </div>
            ) : activeRecord ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-border bg-surface-muted px-4 py-3">
                  <span className="font-mono text-lg font-black tracking-wider text-foreground">
                    {showActivePassword ? activeRecord.password : "••••••••"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowActivePassword((v) => !v)}
                    className="text-muted-foreground hover:text-foreground"
                    aria-label="Toggle active password visibility"
                  >
                    {showActivePassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-border px-3 py-2">
                    <p className="font-semibold uppercase text-muted-foreground">
                      Created Date
                    </p>
                    <p className="mt-0.5 font-bold text-foreground">
                      {formatDateTime(activeRecord.createdAt)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border px-3 py-2">
                    <p className="font-semibold uppercase text-muted-foreground">
                      Times Used
                    </p>
                    <p className="mt-0.5 text-base font-black text-foreground tabular-nums">
                      {activeRecord.usageCount ?? activeRecord.usageLogs?.length ?? 0}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed border-border bg-surface-muted px-4 py-6 text-center text-sm text-muted-foreground">
                No waive off password configured yet. Set one on the left to enable
                bill waiving.
              </p>
            )}
          </div>

          {activeRecord && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedRecord(activeRecord)}
              className="self-start font-semibold"
            >
              <History className="mr-1.5 h-4 w-4" />
              View Active Usage Logs
            </Button>
          )}
        </div>
      </div>

      {/* Password History Table */}
      <div className="rounded-xl border border-border bg-surface shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <History className="h-4 w-4" />
            Password History
          </h2>
          <span className="text-xs font-semibold text-muted-foreground">
            {history.length} total
          </span>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-surface-muted">
              <TableRow>
                <TableHead>Password</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created Date</TableHead>
                <TableHead>Last Used Order(s)</TableHead>
                <TableHead className="text-center">Total Uses</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : history.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    No password history found.
                  </TableCell>
                </TableRow>
              ) : (
                history.map((rec) => {
                  const logs = Array.isArray(rec.usageLogs) ? rec.usageLogs : [];
                  const totalUses = rec.usageCount ?? logs.length;
                  const orderNums = logs
                    .map((l) => l.orderNumber || l.orderId?.orderNumber)
                    .filter(Boolean);
                  const orderPreview =
                    orderNums.length === 0
                      ? "—"
                      : orderNums.length <= 3
                        ? orderNums.map((n) => `#${n}`).join(", ")
                        : `${orderNums
                            .slice(0, 3)
                            .map((n) => `#${n}`)
                            .join(", ")} +${orderNums.length - 3} more`;

                  return (
                    <TableRow key={rec._id}>
                      <TableCell className="font-mono font-bold text-foreground">
                        {rec.password}
                      </TableCell>
                      <TableCell>
                        {rec.isActive ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            Active
                          </span>
                        ) : (
                          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-bold text-zinc-700">
                            Previous
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        <div>{formatDateTime(rec.createdAt)}</div>
                        {rec.deactivatedAt && (
                          <div className="text-[11px] text-zinc-400">
                            Replaced: {formatDateTime(rec.deactivatedAt)}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-foreground">
                        {orderPreview}
                      </TableCell>
                      <TableCell className="text-center font-black tabular-nums text-foreground">
                        {totalUses}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedRecord(rec)}
                          className="gap-1.5"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Details
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Password Usage Details Modal */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-border p-5">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-black text-foreground">
                  <KeyRound className="h-5 w-5 text-primary" />
                  Password Usage Details
                </h3>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">
                  Password:{" "}
                  <span className="font-mono font-bold text-foreground">
                    {selectedRecord.password}
                  </span>{" "}
                  · Created {formatDateTime(selectedRecord.createdAt)} · Used{" "}
                  <span className="font-bold text-foreground">
                    {selectedRecord.usageCount ?? selectedRecord.usageLogs?.length ?? 0}
                  </span>{" "}
                  time(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedRecord(null);
                  setSelectedLog(null);
                }}
                className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {!selectedRecord.usageLogs || selectedRecord.usageLogs.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border bg-surface-muted py-10 text-center text-sm text-muted-foreground">
                  This password has not been used yet.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader className="bg-surface-muted">
                      <TableRow>
                        <TableHead>Date &amp; Time</TableHead>
                        <TableHead>Employee</TableHead>
                        <TableHead>Order #</TableHead>
                        <TableHead>Table</TableHead>
                        <TableHead>Total</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead className="text-right">Order</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...selectedRecord.usageLogs]
                        .sort((a, b) => new Date(b.usedAt) - new Date(a.usedAt))
                        .map((log, idx) => {
                          const empName =
                            log.employeeName ||
                            log.employeeId?.name ||
                            `${log.employeeId?.firstName || ""} ${log.employeeId?.lastName || ""}`.trim() ||
                            "Unknown";
                          const orderNum =
                            log.orderNumber || log.orderId?.orderNumber || "—";
                          const total =
                            log.orderSnapshot?.totalAmount ??
                            log.orderId?.totalAmount ??
                            0;
                          return (
                            <TableRow key={log._id || idx}>
                              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                {formatDateTime(log.usedAt)}
                              </TableCell>
                              <TableCell className="text-xs font-semibold text-foreground">
                                <div className="flex items-center gap-1.5">
                                  <User className="h-3.5 w-3.5 text-muted-foreground" />
                                  <span>{empName}</span>
                                </div>
                                {log.employeeRole && (
                                  <span className="text-[10px] uppercase text-muted-foreground">
                                    {log.employeeRole}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="font-bold text-foreground">
                                #{orderNum}
                              </TableCell>
                              <TableCell className="text-xs text-foreground">
                                {log.tableNo || log.orderSnapshot?.tableNo || "—"}
                              </TableCell>
                              <TableCell className="font-bold tabular-nums text-foreground">
                                {money(total)}
                              </TableCell>
                              <TableCell className="max-w-[200px] text-xs text-muted-foreground">
                                {log.reason || "—"}
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setSelectedLog(log)}
                                  className="gap-1"
                                >
                                  <ReceiptText className="h-3.5 w-3.5" />
                                  Order Details
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                    </TableBody>
                  </Table>
                </div>
              )}

              {selectedLog && (
                <div className="rounded-xl border border-border bg-surface-muted p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-foreground">
                      Order #{selectedLog.orderNumber || selectedLog.orderId?.orderNumber}{" "}
                      Snapshot
                    </h4>
                    <button
                      type="button"
                      onClick={() => setSelectedLog(null)}
                      className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                    >
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-muted-foreground">Table</p>
                      <p className="font-bold text-foreground">
                        {selectedLog.orderSnapshot?.tableNo || selectedLog.tableNo || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Subtotal</p>
                      <p className="font-bold text-foreground">
                        {money(selectedLog.orderSnapshot?.subTotal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Tax</p>
                      <p className="font-bold text-foreground">
                        {money(selectedLog.orderSnapshot?.taxTotal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Total</p>
                      <p className="font-black text-foreground">
                        {money(selectedLog.orderSnapshot?.totalAmount)}
                      </p>
                    </div>
                  </div>
                  {Array.isArray(selectedLog.orderSnapshot?.items) &&
                    selectedLog.orderSnapshot.items.length > 0 && (
                      <div className="rounded-lg border border-border bg-surface p-3 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase text-muted-foreground">
                          Items
                        </p>
                        {selectedLog.orderSnapshot.items.map((it, i) => (
                          <div
                            key={i}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="font-semibold text-foreground">
                              {it.qty || 1} × {it.name}
                              {it.size ? ` (${it.size})` : ""}
                            </span>
                            <span className="font-bold tabular-nums text-foreground">
                              {money(it.price)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
