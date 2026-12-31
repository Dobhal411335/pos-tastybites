"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bluetooth,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Usb,
  Wifi,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import DeleteDialog from "@/components/common/DeleteDialog";
import NetworkErrorPanel from "@/components/common/NetworkErrorPanel";
import { useAuth } from "@/components/providers/AuthProvider";
import { canManagePrinters } from "@/utils/floorRoles";
import { employeeFetch } from "@/lib/employeeFetch";
import { buildTestTicket } from "@/lib/printing/escpos";
import {
  getInstantPrintMode,
  notifyPrintersUpdated,
  setInstantPrintMode,
} from "@/lib/printing/localPrinterCache";
import {
  getLocalSubnets,
  isElectronDesktop,
  listUsbPrinters,
  scanBluetoothPrinters,
  scanSubnetForPrinters,
  subnetPrefixFromHost,
} from "@/lib/printing/networkScan";

const TARGET_LABELS = {
  KITCHEN: "Kitchen (KOT)",
  COUNTER: "Bar / Counter",
  RECEIPT: "Customer Receipt",
};

const ORDER_TYPE_OPTIONS = [
  { value: "TAKE_AWAY", label: "Take away" },
  { value: "DINE_IN", label: "Dine In" },
  { value: "DELIVERY", label: "Delivery" },
];

const PAPER_SIZES = [58, 72, 78, 80];

const PRINT_BRIDGE_URL =
  (typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_PRINT_BRIDGE_URL) ||
  "http://127.0.0.1:9105";

const BUILTIN_SYSTEM_NAME = "BUILTIN";

const EMPTY_FORM = {
  name: "",
  target: "RECEIPT",
  /** NETWORK | BLUETOOTH | USB | BUILTIN_USB */
  connection: "NETWORK",
  host: "",
  port: "9100",
  bluetoothAddress: "",
  systemPrinterName: "",
  paperWidthMm: 80,
  protocol: "ESCPOS",
  orderTypes: ["TAKE_AWAY", "DINE_IN", "DELIVERY"],
  enabled: true,
};

function isBuiltInUsb(printer) {
  if (String(printer?.connectionType || "").toUpperCase() !== "USB") return false;
  const sys = String(printer?.systemPrinterName || "").trim().toUpperCase();
  return (
    sys === "BUILTIN" ||
    sys === "ANDROID_BUILTIN" ||
    sys === "ANDROID-BUILTIN"
  );
}

function formConnectionFromPrinter(printer) {
  const conn = String(printer?.connectionType || "").toUpperCase();
  if (conn === "BLUETOOTH") return "BLUETOOTH";
  if (isBuiltInUsb(printer)) return "BUILTIN_USB";
  if (conn === "USB") return "USB";
  return "NETWORK";
}

function connectionLabel(printer) {
  if (isBuiltInUsb(printer)) {
    return `Built-in USB (${printer.systemPrinterName || "BUILTIN"})`;
  }
  const conn = String(printer?.connectionType || "").toUpperCase();
  if (conn === "BLUETOOTH") {
    return `Bluetooth ${printer.bluetoothAddress || ""}`.trim();
  }
  if (conn === "USB") {
    return printer.systemPrinterName || "USB (Windows bridge)";
  }
  if (printer?.host) {
    return `${printer.host}:${printer.port || 9100}`;
  }
  return conn || "—";
}

function statusFromPrinter(printer) {
  if (printer.enabled === false) {
    return { label: "Off", tone: "muted" };
  }
  const reach = printer.lastReachability;
  if (reach?.status === "reachable") {
    return { label: "Online", tone: "good" };
  }
  if (reach?.status === "unreachable") {
    return { label: "Offline", tone: "bad", error: reach.error };
  }
  return { label: "Unknown", tone: "muted" };
}

function toneClass(tone) {
  if (tone === "good") return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (tone === "bad") return "bg-red-100 text-red-800 border-red-200";
  return "bg-zinc-100 text-zinc-600 border-zinc-200";
}

export default function PrinterManagementView({ mode = "admin" }) {
  const { user } = useAuth();
  const canEdit = mode === "admin" ? true : canManagePrinters(user?.role);

  const [printers, setPrinters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const [showForm, setShowForm] = useState(mode === "admin");
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);

  const [testingId, setTestingId] = useState(null);
  const [probingId, setProbingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Discovery states — never wiped on purpose/connection change or bridge poll failure
  const [desktopMode, setDesktopMode] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState("unknown");
  const [usbSource, setUsbSource] = useState(null);
  const [bridgePrinters, setBridgePrinters] = useState([]);
  const [refreshingUsb, setRefreshingUsb] = useState(false);

  const [scanPrefix, setScanPrefix] = useState("192.168.1");
  const [scanningNet, setScanningNet] = useState(false);
  const [discoveredNet, setDiscoveredNet] = useState([]);

  const [scanningBt, setScanningBt] = useState(false);
  const [discoveredBt, setDiscoveredBt] = useState([]);
  const [instantPrint, setInstantPrint] = useState(false);

  const fetcher = useCallback(
    (url, init = {}) =>
      mode === "sales"
        ? employeeFetch(url, { cache: "no-store", ...init })
        : fetch(url, { cache: "no-store", credentials: "include", ...init }),
    [mode],
  );

  const loadPrinters = useCallback(async () => {
    try {
      const endpoint = mode === "sales" ? "/api/sales/printers" : "/api/admin/printers";
      const res = await fetcher(endpoint);
      const json = await res.json();
      if (!json?.success) {
        throw new Error(json?.message || "Failed to load printers");
      }
      setLoadError(null);
      const list = Array.isArray(json.data) ? json.data : [];
      setPrinters(list);
      notifyPrintersUpdated(list);
    } catch (err) {
      const msg = err?.message || "Failed to load printers";
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [fetcher, mode]);

  const fetchBridge = useCallback(async () => {
    try {
      const healthRes = await fetch(`${PRINT_BRIDGE_URL}/health`, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
      });
      if (!healthRes.ok) throw new Error("health failed");
      const health = await healthRes.json();
      if (health?.status !== "ok") throw new Error("not ok");

      setBridgeStatus("ok");
      const listRes = await fetch(`${PRINT_BRIDGE_URL}/printers`, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
      });
      if (listRes.ok) {
        const list = await listRes.json();
        if (Array.isArray(list) && list.length > 0) {
          setBridgePrinters(list);
          setUsbSource((prev) => prev || "bridge");
        }
      }
    } catch {
      setBridgeStatus("down");
      // Intentionally do NOT wipe bridgePrinters here so Electron/previously discovered printers stay visible.
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await Promise.all([loadPrinters(), fetchBridge()]);
      const desktop = isElectronDesktop();
      setDesktopMode(desktop);
      setInstantPrint(getInstantPrintMode());
      const subnets = await getLocalSubnets();
      if (subnets.length) setScanPrefix(subnets[0]);
      try {
        const { source, printers: usbList } = await listUsbPrinters({
          bridgeUrl: PRINT_BRIDGE_URL,
        });
        if (Array.isArray(usbList) && usbList.length > 0) {
          setUsbSource(source);
          setBridgePrinters(usbList);
        }
      } catch {
        // Ignore initial discovery error when bridge/Electron is not running yet
      }
    })();

    const t = setInterval(() => {
      void fetchBridge();
    }, 15_000);
    return () => clearInterval(t);
  }, [loadPrinters, fetchBridge]);

  const sorted = useMemo(() => {
    const order = { KITCHEN: 0, COUNTER: 1, RECEIPT: 2 };
    return [...printers].sort(
      (a, b) => (order[a.target] ?? 9) - (order[b.target] ?? 9),
    );
  }, [printers]);

  const enabledPrinters = useMemo(
    () => sorted.filter((p) => p.enabled !== false),
    [sorted],
  );

  // Existing printers matching the currently selected Purpose & Connection
  const matchingExistingPrinters = useMemo(() => {
    return sorted.filter(
      (p) =>
        p.target === form.target &&
        formConnectionFromPrinter(p) === form.connection,
    );
  }, [sorted, form.target, form.connection]);

  const startNetworkScan = useCallback(async () => {
    const inferred =
      subnetPrefixFromHost(form.host) ||
      sorted.map((p) => subnetPrefixFromHost(p.host)).find(Boolean) ||
      scanPrefix;
    const prefix = (inferred || scanPrefix || "192.168.1").trim();
    if (!prefix) {
      toast.error("Enter a subnet prefix like 192.168.1");
      return;
    }
    setScanPrefix(prefix);
    setScanningNet(true);
    try {
      const found = await scanSubnetForPrinters({
        subnetPrefix: prefix,
        port: Number(form.port) || 9100,
        bridgeUrl: PRINT_BRIDGE_URL,
      });
      if (Array.isArray(found) && found.length > 0) {
        setDiscoveredNet(found);
        toast.success(`Found ${found.length} printer(s) on ${prefix}.x`);
      } else {
        toast.message(
          `No printers responded on ${prefix}.x:${Number(form.port) || 9100}`,
        );
      }
    } catch (err) {
      toast.error(
        err?.message ||
          "LAN scan needs Desktop POS or a running local print bridge.",
      );
    } finally {
      setScanningNet(false);
    }
  }, [form.host, form.port, scanPrefix, sorted]);

  const refreshUsbList = useCallback(async () => {
    setRefreshingUsb(true);
    try {
      const { source, printers: usbList } = await listUsbPrinters({
        bridgeUrl: PRINT_BRIDGE_URL,
      });
      setUsbSource(source);
      if (Array.isArray(usbList) && usbList.length > 0) {
        setBridgePrinters(usbList);
        toast.success(`Found ${usbList.length} Windows printer(s)`);
      } else {
        toast.message("No Windows printers returned");
      }
    } catch (err) {
      toast.error(
        err?.message ||
          "Print bridge not running — start it or use Desktop POS to list USB printers.",
      );
    } finally {
      setRefreshingUsb(false);
    }
  }, []);

  const startBluetoothScan = useCallback(async () => {
    setScanningBt(true);
    try {
      const devices = await scanBluetoothPrinters();
      if (Array.isArray(devices) && devices.length > 0) {
        setDiscoveredBt(devices);
        toast.success(`Found ${devices.length} Bluetooth device(s)`);
      } else {
        toast.message(
          "No paired Bluetooth devices found. Pair the printer in Windows Bluetooth Settings first.",
        );
      }
    } catch (err) {
      toast.error(err?.message || "Bluetooth scan failed");
    } finally {
      setScanningBt(false);
    }
  }, []);

  const selectConnection = (connection) => {
    setForm((p) => ({
      ...p,
      connection,
      name:
        connection === "BUILTIN_USB" ? p.name || "Built-in Receipt" : p.name,
      systemPrinterName:
        connection === "BUILTIN_USB"
          ? BUILTIN_SYSTEM_NAME
          : p.systemPrinterName,
    }));
    if (connection === "USB" && bridgePrinters.length === 0) {
      void refreshUsbList();
    } else if (connection === "BLUETOOTH" && isElectronDesktop() && discoveredBt.length === 0) {
      void startBluetoothScan();
    }
  };

  const openCreate = () => {
    setEditId(null);
    setForm({ ...EMPTY_FORM });
    setShowForm(true);
  };

  const openEdit = (printer) => {
    setEditId(String(printer._id));
    const connection = formConnectionFromPrinter(printer);
    setForm({
      name: printer.name || "",
      target: printer.target || "RECEIPT",
      connection,
      host: printer.host || "",
      port: String(printer.port || 9100),
      bluetoothAddress: printer.bluetoothAddress || "",
      systemPrinterName:
        connection === "BUILTIN_USB"
          ? BUILTIN_SYSTEM_NAME
          : printer.systemPrinterName || "",
      paperWidthMm: Number(printer.paperWidthMm) || 80,
      protocol: String(printer.protocol || "ESCPOS").toUpperCase() === "STAR" ? "STAR" : "ESCPOS",
      orderTypes:
        Array.isArray(printer.orderTypes) && printer.orderTypes.length
          ? [...printer.orderTypes]
          : ["TAKE_AWAY", "DINE_IN", "DELIVERY"],
      enabled: printer.enabled !== false,
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleOrderType = (val) => {
    setForm((prev) => {
      const has = prev.orderTypes.includes(val);
      if (has && prev.orderTypes.length === 1) return prev;
      return {
        ...prev,
        orderTypes: has
          ? prev.orderTypes.filter((t) => t !== val)
          : [...prev.orderTypes, val],
      };
    });
  };

  const savePrinter = async () => {
    const name = form.name.trim();
    if (!name) {
      toast.error("Enter a printer name");
      return;
    }

    let connectionType = "LAN";
    let host = null;
    let port = 9100;
    let systemPrinterName = null;
    let bluetoothAddress = null;

    if (form.connection === "NETWORK") {
      host = form.host.trim();
      port = Number(form.port) || 9100;
      if (!host) {
        toast.error("Enter or pick a printer IP address");
        return;
      }
    } else if (form.connection === "BLUETOOTH") {
      connectionType = "BLUETOOTH";
      bluetoothAddress = form.bluetoothAddress.trim() || null;
      if (!bluetoothAddress) {
        toast.error("Select a paired Bluetooth printer or enter its address");
        return;
      }
    } else if (form.connection === "USB") {
      connectionType = "USB";
      systemPrinterName = form.systemPrinterName.trim();
      if (!systemPrinterName) {
        toast.error("Select a Windows USB printer card or enter its printer name");
        return;
      }
    } else if (form.connection === "BUILTIN_USB") {
      connectionType = "USB";
      systemPrinterName = BUILTIN_SYSTEM_NAME;
    }

    setSaving(true);
    try {
      const payload = {
        name,
        target: form.target,
        purpose: form.target,
        type: "THERMAL",
        connectionType,
        host,
        port,
        bluetoothAddress,
        systemPrinterName,
        paperWidthMm: Number(form.paperWidthMm) || 80,
        protocol: form.protocol === "STAR" ? "STAR" : "ESCPOS",
        orderTypes: form.orderTypes,
        location:
          form.target === "KITCHEN"
            ? "KITCHEN"
            : form.target === "COUNTER"
              ? "BAR"
              : "COUNTER",
        enabled: form.enabled,
      };

      const url = editId ? `/api/admin/printers/${editId}` : "/api/admin/printers";
      const res = await fetcher(url, {
        method: editId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || "Failed to save printer");
      }

      toast.success(editId ? "Printer updated" : "Printer added");
      setEditId(null);
      setForm({ ...EMPTY_FORM });
      if (mode === "sales") setShowForm(false);
      await loadPrinters();
    } catch (err) {
      toast.error(err?.message || "Failed to save printer");
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (printer, enabled) => {
    try {
      const res = await fetcher(`/api/admin/printers/${printer._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || "Failed to update printer");
      }
      toast.success(enabled ? "Printer turned on" : "Printer turned off");
      await loadPrinters();
    } catch (err) {
      toast.error(err?.message || "Failed to update printer");
    }
  };

  const testPrinter = async (printer) => {
    setTestingId(String(printer._id));
    try {
      const isWinUsb =
        String(printer.connectionType || "").toUpperCase() === "USB" &&
        !isBuiltInUsb(printer);

      if (isWinUsb) {
        if (isElectronDesktop() && typeof window.electronPOS?.printUsb === "function") {
          const dataBase64 = buildTestTicket({
            name: printer.name,
            target: printer.target,
            connectionType: "USB",
            paperWidthMm: printer.paperWidthMm,
            protocol: printer.protocol,
          });
          const result = await window.electronPOS.printUsb({
            systemPrinterName: printer.systemPrinterName,
            dataBase64,
          });
          if (!result?.success) {
            throw new Error(result?.error || "USB test print failed");
          }
          toast.success(`Test print sent to ${printer.systemPrinterName}`);
          return;
        }
        if (bridgeStatus === "ok") {
          const res = await fetch(`${PRINT_BRIDGE_URL}/print`, {
            method: "POST",
            mode: "cors",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              printerName: printer.systemPrinterName,
              printType: "RECEIPT",
              test: true,
              paperWidthMm: printer.paperWidthMm,
            }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok || json?.success === false) {
            throw new Error(json?.error || "USB bridge test print failed");
          }
          toast.success(`Test print sent to ${printer.systemPrinterName}`);
          return;
        }
      }

      const endpoint =
        mode === "sales"
          ? `/api/sales/printers/${printer._id}/test`
          : `/api/admin/printers/${printer._id}/test`;
      const res = await fetcher(endpoint, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || "Failed to send test print");
      }
      toast.success(json.message || `Test print sent to ${printer.name}`);
    } catch (err) {
      toast.error(err?.message || "Test print failed");
    } finally {
      setTestingId(null);
    }
  };

  const probePrinter = async (printer) => {
    setProbingId(String(printer._id));
    try {
      const endpoint =
        mode === "sales"
          ? `/api/sales/printers/${printer._id}/probe`
          : `/api/admin/printers/${printer._id}/probe`;
      const res = await fetcher(endpoint, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || "Probe failed");
      }
      toast.success(json.message || "Reachability check requested");
      setTimeout(() => void loadPrinters(), 1200);
    } catch (err) {
      toast.error(err?.message || "Failed to check printer");
    } finally {
      setProbingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetcher(`/api/admin/printers/${deleteTarget._id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.message || "Failed to delete printer");
      }
      toast.success("Printer removed");
      setDeleteTarget(null);
      if (editId === String(deleteTarget._id)) {
        setEditId(null);
        setForm({ ...EMPTY_FORM });
      }
      await loadPrinters();
    } catch (err) {
      toast.error(err?.message || "Failed to delete printer");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 flex items-center gap-2">
            <Printer className="w-6 h-6 text-orange-600" />
            Printers
          </h1>
          <p className="text-sm text-stone-500 mt-1">
            Shared printer configuration across Admin, Sales Web, and Mobile POS. Select a purpose &amp; connection to pick from discovered printer cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadPrinters()}
            disabled={loading}
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {canEdit && (
            <Button
              type="button"
              size="sm"
              className="bg-orange-500 hover:bg-orange-600 text-white"
              onClick={openCreate}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              New Printer
            </Button>
          )}
        </div>
      </div>

      {/* Status Badges */}
      <div className="flex flex-wrap items-center gap-2">
        {desktopMode && (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
            Desktop Print Agent Active
          </Badge>
        )}
        <Badge
          variant="outline"
          className={
            bridgeStatus === "ok"
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-zinc-50 text-zinc-600 border-zinc-200"
          }
        >
          {bridgeStatus === "ok"
            ? "Local Print Bridge Connected"
            : desktopMode
              ? "Using Desktop IPC"
              : "Print Bridge Offline (127.0.0.1:9105)"}
        </Badge>
        {enabledPrinters.length === 1 && (
          <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-200">
            Single Printer Mode: {enabledPrinters[0].name} handles all jobs
          </Badge>
        )}
      </div>

      {/* Local-First Instant Print Setting (Windows Desktop & Sales Printers) */}
      {(desktopMode || mode === "sales") && (
        <Card className="border-emerald-200 bg-emerald-50/40 shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-stone-900">
                <span>Instant Local Print (Single Terminal Mode)</span>
                {!desktopMode && (
                  <Badge variant="outline" className="border-amber-200 bg-amber-50 text-[10px] font-medium text-amber-800">
                    Desktop app active on print PC
                  </Badge>
                )}
              </div>
              <p className="text-xs text-stone-600">
                Caches printer settings on this PC and prints immediately without waiting for a server claim lock (&lt; 1s). Disable if multiple Windows PCs share the same printer.
                {!desktopMode && " Toggle this inside the Windows desktop app on the main print PC so it applies to that terminal."}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Switch
                checked={instantPrint}
                onCheckedChange={(checked) => {
                  setInstantPrint(checked);
                  setInstantPrintMode(checked);
                  toast.success(
                    checked
                      ? "Instant Local Print enabled on this device"
                      : "Multi-terminal claim lock restored",
                  );
                }}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Create / Edit Form */}
      {canEdit && showForm && (
        <Card className="border-stone-200 bg-white shadow-sm">
          <CardHeader className="pb-3 border-b border-stone-100">
            <CardTitle className="text-lg font-bold text-stone-900">
              {editId ? "Edit Printer" : "Add / Configure Printer"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Printer Name</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Bar Counter / Kitchen"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Purpose (Target)</Label>
                <Select
                  value={form.target}
                  onValueChange={(target) => setForm((p) => ({ ...p, target }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TARGET_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Connection Type</Label>
                <Select
                  value={form.connection}
                  onValueChange={(connection) => selectConnection(connection)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NETWORK">WIFI or Ethernet (LAN)</SelectItem>
                    <SelectItem value="USB">USB (Windows bridge)</SelectItem>
                    <SelectItem value="BLUETOOTH">Bluetooth</SelectItem>
                    <SelectItem value="BUILTIN_USB">Built-in USB (Android POS)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Existing Printers matching Purpose + Connection */}
            {matchingExistingPrinters.length > 0 && (
              <div className="space-y-2 rounded-lg border border-orange-200/80 bg-orange-50/40 p-3">
                <div className="text-xs font-semibold text-orange-900 uppercase tracking-wide">
                  Existing {TARGET_LABELS[form.target]} ({form.connection}) Printers
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {matchingExistingPrinters.map((mp) => (
                    <button
                      key={mp._id}
                      type="button"
                      onClick={() => openEdit(mp)}
                      className="text-left rounded-lg border border-orange-200 bg-white p-3 hover:border-orange-400 transition-colors shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-stone-900 truncate">{mp.name}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {mp.enabled === false ? "Off" : "Active"}
                        </Badge>
                      </div>
                      <div className="text-xs text-stone-500 mt-1 truncate">
                        {connectionLabel(mp)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* NETWORK Cards + Inputs */}
            {form.connection === "NETWORK" && (
              <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-sm font-semibold text-stone-800 flex items-center gap-1.5">
                    <Wifi className="w-4 h-4 text-sky-600" />
                    Discovered LAN / Wi-Fi Printers
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      value={scanPrefix}
                      onChange={(e) => setScanPrefix(e.target.value)}
                      placeholder="192.168.1"
                      className="w-36 h-8 bg-white text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={scanningNet}
                      onClick={() => void startNetworkScan()}
                      className="h-8 bg-white"
                    >
                      {scanningNet ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                      )}
                      Scan LAN
                    </Button>
                  </div>
                </div>

                {discoveredNet.length > 0 ? (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {discoveredNet.map((d) => {
                      const selected = form.host === d.host;
                      return (
                        <button
                          key={`${d.host}:${d.port}`}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              host: d.host,
                              port: String(d.port || 9100),
                              name: p.name || `${TARGET_LABELS[p.target]} (${d.host})`,
                            }))
                          }
                          className={`text-left rounded-lg border p-3 transition-all ${
                            selected
                              ? "border-orange-500 bg-orange-50 ring-1 ring-orange-500"
                              : "border-stone-200 bg-white hover:border-orange-300"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm text-stone-900">
                              {d.host}
                            </span>
                            {selected && <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />}
                          </div>
                          <div className="text-xs text-stone-500 mt-0.5">
                            Port {d.port || 9100} • TCP/ESC-POS
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500">
                    Click <strong>Scan LAN</strong> to discover printers as cards, or enter IP &amp; port manually below.
                  </p>
                )}

                <div className="grid gap-3 sm:grid-cols-2 pt-1">
                  <div className="space-y-1">
                    <Label className="text-xs">IP Address</Label>
                    <Input
                      value={form.host}
                      onChange={(e) => setForm((p) => ({ ...p, host: e.target.value }))}
                      placeholder="192.168.1.100"
                      className="bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Port</Label>
                    <Input
                      value={form.port}
                      onChange={(e) => setForm((p) => ({ ...p, port: e.target.value }))}
                      placeholder="9100"
                      className="bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* USB Cards + Manual Fallback */}
            {form.connection === "USB" && (
              <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-sm font-semibold text-stone-800 flex items-center gap-1.5">
                    <Usb className="w-4 h-4 text-emerald-600" />
                    Windows USB / System Printers
                    {usbSource && (
                      <Badge variant="outline" className="text-[10px] ml-1">
                        via {usbSource}
                      </Badge>
                    )}
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={refreshingUsb}
                    onClick={() => void refreshUsbList()}
                    className="h-8 bg-white"
                  >
                    {refreshingUsb ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Refresh USB list
                  </Button>
                </div>

                {bridgePrinters.length > 0 ? (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {bridgePrinters.map((bp) => {
                      const selected = form.systemPrinterName === bp.name;
                      return (
                        <button
                          key={bp.name}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              systemPrinterName: bp.name,
                              name: p.name || bp.name,
                            }))
                          }
                          className={`text-left rounded-lg border p-3 transition-all ${
                            selected
                              ? "border-orange-500 bg-orange-50 ring-1 ring-orange-500"
                              : "border-stone-200 bg-white hover:border-orange-300"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm text-stone-900 truncate">
                              {bp.name}
                            </span>
                            {selected && (
                              <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs text-stone-500 mt-0.5">
                            {bp.status ? `Status: ${bp.status}` : "Windows Spooler"}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500">
                    No USB printers listed yet. Start the local print bridge or open Desktop POS and click <strong>Refresh USB list</strong>, or type the Windows printer name below.
                  </p>
                )}

                <div className="space-y-1 pt-1">
                  <Label className="text-xs">Selected / Custom Windows Printer Name</Label>
                  <Input
                    value={form.systemPrinterName}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, systemPrinterName: e.target.value }))
                    }
                    placeholder="e.g. POS80 Printer"
                    className="bg-white"
                  />
                </div>
              </div>
            )}

            {/* BLUETOOTH Cards + Input */}
            {form.connection === "BLUETOOTH" && (
              <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-sm font-semibold text-stone-800 flex items-center gap-1.5">
                    <Bluetooth className="w-4 h-4 text-blue-600" />
                    Paired Bluetooth Printers
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={scanningBt}
                    onClick={() => void startBluetoothScan()}
                    className="h-8 bg-white"
                  >
                    {scanningBt ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Scan Bluetooth
                  </Button>
                </div>

                {discoveredBt.length > 0 && (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {discoveredBt.map((d) => {
                      const selected = form.bluetoothAddress === d.address;
                      return (
                        <button
                          key={d.address}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({
                              ...p,
                              bluetoothAddress: d.address,
                              name: p.name || d.name || "Bluetooth Printer",
                            }))
                          }
                          className={`text-left rounded-lg border p-3 transition-all ${
                            selected
                              ? "border-orange-500 bg-orange-50 ring-1 ring-orange-500"
                              : "border-stone-200 bg-white hover:border-orange-300"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-sm text-stone-900 truncate">
                              {d.name || "Bluetooth Device"}
                            </span>
                            {selected && (
                              <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs text-stone-500 mt-0.5">{d.address}</div>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="space-y-1">
                  <Label className="text-xs">Bluetooth MAC / Address</Label>
                  <Input
                    value={form.bluetoothAddress}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, bluetoothAddress: e.target.value }))
                    }
                    placeholder="AA:BB:CC:DD:EE:FF"
                    className="bg-white"
                  />
                </div>
              </div>
            )}

            {/* BUILTIN USB Info */}
            {form.connection === "BUILTIN_USB" && (
              <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600">
                Uses the POS tablet&apos;s built-in thermal printer (<code>BUILTIN</code>).
              </div>
            )}

            {/* Order types & Paper width */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Order Types</Label>
                <div className="flex flex-wrap gap-2">
                  {ORDER_TYPE_OPTIONS.map((opt) => {
                    const active = form.orderTypes.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleOrderType(opt.value)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "border-orange-500 bg-orange-50 text-orange-800"
                            : "border-stone-200 bg-white text-stone-600"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Paper Width (mm)</Label>
                <div className="flex flex-wrap gap-2">
                  {PAPER_SIZES.map((mm) => (
                    <button
                      key={mm}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, paperWidthMm: mm }))}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        Number(form.paperWidthMm) === mm
                          ? "border-orange-500 bg-orange-50 text-orange-800"
                          : "border-stone-200 bg-white text-stone-600"
                      }`}
                    >
                      {mm} mm
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Command Protocol</Label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { value: "ESCPOS", label: "ESC/POS" },
                    { value: "STAR", label: "Star Line Mode (TSP100)" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, protocol: opt.value }))}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        (form.protocol || "ESCPOS") === opt.value
                          ? "border-orange-500 bg-orange-50 text-orange-800"
                          : "border-stone-200 bg-white text-stone-600"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
              <div className="flex items-center gap-2">
                <Switch
                  checked={form.enabled}
                  onCheckedChange={(enabled) => setForm((p) => ({ ...p, enabled }))}
                />
                <span className="text-sm font-medium text-stone-700">Enabled</span>
              </div>

              <div className="flex items-center gap-2">
                {(editId || mode === "sales") && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditId(null);
                      setForm({ ...EMPTY_FORM });
                      if (mode === "sales") setShowForm(false);
                    }}
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => void savePrinter()}
                  className="bg-orange-500 hover:bg-orange-600 text-white"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <Printer className="w-4 h-4 mr-1.5" />
                  )}
                  {editId ? "Update Printer" : "Save Printer"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Saved Printers List */}
      {loadError ? (
        <NetworkErrorPanel message={loadError} onRetry={() => void loadPrinters()} />
      ) : loading ? (
        <div className="flex items-center justify-center py-12 text-stone-500 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Loading printers...</span>
        </div>
      ) : sorted.length === 0 ? (
        <Card className="border-stone-200 bg-white">
          <CardContent className="py-10 text-center text-sm text-stone-500">
            No printers configured yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((printer) => {
            const st = statusFromPrinter(printer);
            const pid = String(printer._id);
            return (
              <Card key={pid} className="border-stone-200 bg-white shadow-xs">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-stone-900 text-base">{printer.name}</div>
                      <div className="text-xs text-stone-500 mt-0.5">
                        {TARGET_LABELS[printer.target] || printer.target} • {printer.paperWidthMm || 80}mm
                        {String(printer.protocol || "").toUpperCase() === "STAR" ? " • Star" : ""}
                      </div>
                    </div>
                    <Badge variant="outline" className={`text-[11px] ${toneClass(st.tone)}`}>
                      {st.label}
                    </Badge>
                  </div>

                  <div className="text-xs text-stone-600 bg-stone-50 rounded-md px-2.5 py-2 border border-stone-100 truncate">
                    {connectionLabel(printer)}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={testingId === pid || printer.enabled === false}
                        onClick={() => void testPrinter(printer)}
                        className="h-8 text-xs"
                      >
                        {testingId === pid ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                        ) : (
                          <Printer className="w-3.5 h-3.5 mr-1" />
                        )}
                        Test
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={probingId === pid || printer.enabled === false}
                        onClick={() => void probePrinter(printer)}
                        className="h-8 text-xs"
                      >
                        {probingId === pid ? (
                          <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5 mr-1" />
                        )}
                        Check
                      </Button>
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <Switch
                          checked={printer.enabled !== false}
                          onCheckedChange={(checked) => void toggleEnabled(printer, checked)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openEdit(printer)}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-600 hover:text-red-700"
                          onClick={() => setDeleteTarget(printer)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <DeleteDialog
        isOpen={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete Printer"
        description={`Remove "${deleteTarget?.name || ""}"? Any queued print jobs for this printer will be cancelled.`}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
