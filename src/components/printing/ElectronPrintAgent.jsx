"use client";

import { useEffect, useRef } from "react";
import { useSocket } from "@/components/providers/SocketProvider";
import { employeeFetch } from "@/lib/employeeFetch";
import {
  buildTestTicket,
  buildStaffPerformanceTicket,
  buildTicketFromJob,
} from "@/lib/printing/escpos";
import {
  getCachedPrinters,
  getInstantPrintMode,
  PRINTERS_UPDATED_EVENT,
  setCachedPrinters,
} from "@/lib/printing/localPrinterCache";
import { todayRestaurantISO } from "@/lib/restaurantTime";
import { toast } from "sonner";

const HEALTH_INTERVAL_MS = 90_000;
const DRAIN_INTERVAL_MS = 10_000;

function isElectronDesktop() {
  return (
    typeof window !== "undefined" &&
    window.electronPOS?.isDesktop &&
    typeof window.electronPOS?.printRaw === "function"
  );
}

function canPrintUsb() {
  return (
    isElectronDesktop() &&
    typeof window.electronPOS?.printUsb === "function"
  );
}

function canProbePrinter() {
  return (
    isElectronDesktop() &&
    typeof window.electronPOS?.probePrinter === "function"
  );
}

function isNetworkPrinter(printer) {
  const type = String(printer?.connectionType || "LAN").toUpperCase();
  return (
    printer?.enabled !== false &&
    (type === "LAN" || type === "NETWORK") &&
    Boolean(String(printer?.host || "").trim())
  );
}

function isBuiltInUsbPrinter(printer) {
  if (String(printer?.connectionType || "").toUpperCase() !== "USB") return false;
  const sys = String(printer?.systemPrinterName || "").trim().toUpperCase();
  return (
    sys === "BUILTIN" ||
    sys === "ANDROID_BUILTIN" ||
    sys === "ANDROID-BUILTIN"
  );
}

function isWindowsUsbPrinter(printer) {
  if (printer?.enabled === false) return false;
  if (String(printer?.connectionType || "").toUpperCase() !== "USB") return false;
  if (isBuiltInUsbPrinter(printer)) return false;
  return Boolean(String(printer?.systemPrinterName || "").trim());
}

function isDesktopPrintable(printer) {
  if (isNetworkPrinter(printer)) return true;
  if (canPrintUsb() && isWindowsUsbPrinter(printer)) return true;
  return false;
}

/**
 * Exactly one enabled desktop-printable printer → use for any target.
 * Multiple → match by target (and optional printerId).
 */
function pickDesktopPrinter(printers, { printerId, printerTarget } = {}) {
  const enabled = (printers || []).filter((p) => isDesktopPrintable(p));
  if (!enabled.length) return null;
  if (printerId) {
    const byId = enabled.find((p) => String(p._id) === String(printerId));
    if (byId) return byId;
  }
  if (enabled.length === 1) return enabled[0];
  if (printerTarget) {
    return enabled.find((p) => p.target === printerTarget) || null;
  }
  return null;
}

/**
 * Listens for print jobs on the sales Socket.IO connection and sends
 * ESC/POS bytes to configured LAN/NETWORK and Windows USB printers via Electron IPC.
 * Drains QUEUED jobs on mount, visibility restore, and printer-online.
 * No-op in a normal browser.
 */
export default function ElectronPrintAgent() {
  const { socket } = useSocket();
  const printersRef = useRef([]);
  const processingRef = useRef(new Set());
  const probingRef = useRef(new Set());
  const drainingRef = useRef(false);

  useEffect(() => {
    if (!isElectronDesktop()) return undefined;

    let cancelled = false;

    // Hydrate immediately from local cache so printing works with 0 network wait.
    const cached = getCachedPrinters();
    if (cached.length) {
      printersRef.current = cached;
    }

    const loadPrinters = async () => {
      try {
        const res = await employeeFetch("/api/sales/printers");
        const json = await res.json();
        if (!cancelled && json.success) {
          const list = json.data || [];
          printersRef.current = list;
          setCachedPrinters(list);
        }
      } catch {
        // silent — keep locally cached printers
      }
    };

    const onLocalPrintersUpdated = (event) => {
      if (Array.isArray(event?.detail)) {
        printersRef.current = event.detail;
      } else {
        void loadPrinters();
      }
    };

    void loadPrinters();
    window.addEventListener(PRINTERS_UPDATED_EVENT, onLocalPrintersUpdated);

    return () => {
      cancelled = true;
      window.removeEventListener(PRINTERS_UPDATED_EVENT, onLocalPrintersUpdated);
    };
  }, []);

  useEffect(() => {
    if (!socket || !isElectronDesktop()) return undefined;

    const findPrinter = (target, printerId) =>
      pickDesktopPrinter(printersRef.current, {
        printerId,
        printerTarget: target,
      });

    const sendToPrinter = async (printer, dataBase64) => {
      if (isWindowsUsbPrinter(printer)) {
        return window.electronPOS.printUsb({
          systemPrinterName: printer.systemPrinterName,
          dataBase64,
        });
      }
      return window.electronPOS.printRaw({
        host: printer.host,
        port: printer.port,
        dataBase64,
      });
    };

    const claimJob = async (jobId) => {
      try {
        const res = await employeeFetch(`/api/sales/print-jobs/${jobId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "claim" }),
        });
        const json = await res.json();
        return !!json?.data?.claimed;
      } catch {
        return false;
      }
    };

    const processJob = async (payload) => {
      const jobId = payload?.printJobId;
      if (!jobId || processingRef.current.has(jobId)) return;

      if (
        payload?.connectionType &&
        String(payload.connectionType).toUpperCase() === "USB" &&
        (!canPrintUsb() || isBuiltInUsbPrinter(payload))
      ) {
        return;
      }

      processingRef.current.add(jobId);

      try {
        if (!printersRef.current.length) {
          const cached = getCachedPrinters();
          if (cached.length) {
            printersRef.current = cached;
          } else {
            try {
              const res = await employeeFetch("/api/sales/printers");
              const json = await res.json();
              if (json.success) {
                printersRef.current = json.data || [];
                setCachedPrinters(printersRef.current);
              }
            } catch {
              // keep cached list if refresh fails
            }
          }
        }

        const printer = findPrinter(
          payload?.printerTarget,
          payload?.printerId,
        );
        if (!printer) {
          return;
        }

        const inlineTicket = payload?.ticketData || null;
        const instantMode = getInstantPrintMode() && Boolean(inlineTicket);

        if (!instantMode) {
          const claimed = await claimJob(jobId);
          if (!claimed) {
            return;
          }
        }

        let job;
        let order;
        let kotItems;
        let restaurant;
        let serverName;
        let guestCount;

        if (inlineTicket) {
          ({
            job,
            order,
            kotItems,
            restaurant = null,
            serverName,
            guestCount,
          } = inlineTicket);
        } else {
          const detailRes = await employeeFetch(`/api/sales/print-jobs/${jobId}`);
          const detailJson = await detailRes.json();
          if (!detailJson.success) {
            throw new Error(detailJson.message || "Failed to load print job");
          }

          ({ job, order, kotItems, restaurant, serverName, guestCount } =
            detailJson.data);
        }

        if (job?.status && job.status !== "PRINTING" && job.status !== "QUEUED") {
          return;
        }

        const dataBase64 = buildTicketFromJob({
          job,
          order,
          kotItems,
          restaurantName:
            restaurant?.name ||
            inlineTicket?.restaurantName ||
            job?.metadata?.restaurantName,
          restaurantDetails: restaurant || null,
          serverName,
          guestCount,
          paperWidthMm: printer?.paperWidthMm,
          protocol: printer?.protocol,
          printerName: printer?.name,
          systemPrinterName: printer?.systemPrinterName,
        });

        const printResult = await sendToPrinter(printer, dataBase64);

        const reportPromise = employeeFetch(`/api/sales/print-jobs/${jobId}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            success: !!printResult?.success,
            errorMessage: printResult?.error,
          }),
        });
        if (!instantMode) {
          await reportPromise;
        } else {
          void reportPromise.catch(() => {});
        }

        if (!printResult?.success) {
          toast.error(printResult?.error || `Print failed (${printer.name})`);
        }
      } catch (err) {
        try {
          await employeeFetch(`/api/sales/print-jobs/${jobId}/complete`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              success: false,
              errorMessage: err?.message || "Electron print agent error",
            }),
          });
        } catch {
          // ignore secondary failure
        }
        toast.error(err?.message || "Auto print failed");
      } finally {
        processingRef.current.delete(jobId);
      }
    };

    const drainQueuedJobs = async () => {
      if (drainingRef.current) return;
      drainingRef.current = true;
      try {
        if (!printersRef.current.length) {
          const cached = getCachedPrinters();
          if (cached.length) {
            printersRef.current = cached;
          }
        }

        const hasPrintable = (printersRef.current || []).some((p) =>
          isDesktopPrintable(p),
        );
        if (!hasPrintable) return;

        const listRes = await employeeFetch(
          `/api/sales/print-jobs?status=QUEUED&limit=20&stats=0&date=${encodeURIComponent(todayRestaurantISO())}`,
        );
        const listJson = await listRes.json();
        const jobs = listJson?.data || [];
        // Group queued jobs by printer so a slow printer never blocks another printer,
        // while preserving order for jobs targeting the same physical printer.
        const jobsByPrinter = new Map();
        for (const job of jobs) {
          const jobId = String(job._id);
          if (processingRef.current.has(jobId)) continue;
          const printer = findPrinter(job.printerTarget, job.printerId);
          if (!printer) continue;
          const printerKey =
            String(printer._id || "") ||
            printer.systemPrinterName ||
            `${printer.host}:${printer.port || 9100}`;
          if (!jobsByPrinter.has(printerKey)) {
            jobsByPrinter.set(printerKey, []);
          }
          jobsByPrinter.get(printerKey).push({ job, jobId });
        }

        await Promise.all(
          Array.from(jobsByPrinter.values()).map(async (group) => {
            for (const { job, jobId } of group) {
              await processJob({
                printJobId: jobId,
                printType: job.printType,
                printerTarget: job.printerTarget,
                printerId: job.printerId,
                status: "QUEUED",
              });
            }
          }),
        );
      } catch (err) {
        console.warn("[ElectronPrintAgent] drain failed:", err);
      } finally {
        drainingRef.current = false;
      }
    };

    const handleTest = async (payload) => {
      if (payload?.connectionType && !isDesktopPrintable(payload)) {
        return;
      }

      const printer =
        pickDesktopPrinter(printersRef.current, {
          printerId: payload?.printerId,
          printerTarget: payload?.target,
        }) ||
        (payload?.host || payload?.systemPrinterName ? payload : null);

      if (!isDesktopPrintable(printer)) {
        return;
      }

      const dataBase64 = buildTestTicket({
        name: printer.name || payload?.name,
        target: printer.target || payload?.target,
        host: printer.host,
        port: printer.port || payload?.port || 9100,
        connectionType: printer.connectionType || "LAN",
        paperWidthMm: printer.paperWidthMm || payload?.paperWidthMm,
        protocol: printer.protocol || payload?.protocol,
        systemPrinterName: printer.systemPrinterName,
      });

      const result = await sendToPrinter(printer, dataBase64);
      if (result?.success) {
        toast.success(`Test print sent to ${printer.name}`);
      } else {
        toast.error(result?.error || "Test print failed");
      }
    };

    const handleStaffPerformancePrint = async (payload) => {
      if (payload?.connectionType && !isDesktopPrintable(payload)) {
        return;
      }

      const printer =
        pickDesktopPrinter(printersRef.current, {
          printerId: payload?.printerId,
          printerTarget: payload?.target,
        }) ||
        (payload?.host || payload?.systemPrinterName ? payload : null);

      if (!isDesktopPrintable(printer)) {
        return;
      }

      const dataBase64 = buildStaffPerformanceTicket(payload, {
        paperWidthMm: printer.paperWidthMm || payload?.paperWidthMm,
        protocol: printer.protocol || payload?.protocol,
        printerName: printer.name,
        systemPrinterName: printer.systemPrinterName,
      });

      const result = await sendToPrinter(printer, dataBase64);
      if (result?.success) {
        toast.success(`Staff performance printed on ${printer.name}`);
      } else {
        toast.error(result?.error || "Staff performance print failed");
      }
    };

    const onNewJob = (payload) => {
      if (payload?.status && payload.status !== "QUEUED") return;
      processJob(payload);
    };

    const handleProbe = async (payload) => {
      if (payload?.connectionType && !isDesktopPrintable(payload)) {
        return;
      }

      const printerId = payload?.printerId;
      if (!printerId || !canProbePrinter()) return;

      const probeKey = payload?.requestId || printerId;
      if (probingRef.current.has(probeKey)) return;
      probingRef.current.add(probeKey);

      try {
        const cached = printersRef.current.find(
          (p) => String(p._id) === String(printerId),
        );
        const targetPrinter = cached || payload;
        const isUsb = isWindowsUsbPrinter(targetPrinter);
        const host = payload?.host || cached?.host;
        const port = payload?.port || cached?.port || 9100;
        const systemPrinterName =
          payload?.systemPrinterName || cached?.systemPrinterName;

        if (!isUsb && !host) {
          await employeeFetch(`/api/admin/printers/${printerId}/probe-result`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              reachable: false,
              error: "No host configured for probe",
              source: "electron",
              requestId: payload?.requestId,
            }),
          });
          return;
        }

        const result = isUsb
          ? await window.electronPOS.probePrinter({ systemPrinterName })
          : await window.electronPOS.probePrinter({ host, port });
        await employeeFetch(`/api/admin/printers/${printerId}/probe-result`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reachable: !!result?.success,
            error: result?.error,
            source: "electron",
            requestId: payload?.requestId,
          }),
        });
        if (result?.success) {
          void drainQueuedJobs();
        }
      } catch (err) {
        try {
          await employeeFetch(`/api/admin/printers/${printerId}/probe-result`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              reachable: false,
              error: err?.message || "Electron probe failed",
              source: "electron",
              requestId: payload?.requestId,
            }),
          });
        } catch {
          // ignore
        }
      } finally {
        probingRef.current.delete(probeKey);
      }
    };

    const probeAllLocal = async () => {
      if (!canProbePrinter()) return;
      const network = (printersRef.current || []).filter((p) =>
        isNetworkPrinter(p),
      );
      for (const printer of network) {
        const printerId = String(printer._id);
        if (probingRef.current.has(printerId)) continue;
        probingRef.current.add(printerId);
        try {
          const result = await window.electronPOS.probePrinter({
            host: printer.host,
            port: printer.port || 9100,
          });
          if (result?.success) {
            void drainQueuedJobs();
          }
        } catch {
          // local health only
        } finally {
          probingRef.current.delete(printerId);
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void (async () => {
          await probeAllLocal();
          await drainQueuedJobs();
        })();
      }
    };

    const onPrinterConfigUpdated = async () => {
      try {
        const res = await employeeFetch("/api/sales/printers");
        const json = await res.json();
        if (json.success) {
          const list = json.data || [];
          printersRef.current = list;
          setCachedPrinters(list);
        }
      } catch {
        // keep cached list
      }
    };

    socket.on("NEW_PRINT_JOB", onNewJob);
    socket.on("PRINTER_TEST", handleTest);
    socket.on("STAFF_PERFORMANCE_PRINT", handleStaffPerformancePrint);
    socket.on("PRINTER_PROBE", handleProbe);
    socket.on("PRINTER_CONFIG_UPDATED", onPrinterConfigUpdated);
    socket.on("connect", drainQueuedJobs);
    document.addEventListener("visibilitychange", onVisibility);

    void drainQueuedJobs();
    void probeAllLocal();
    const drainTimer = setInterval(() => {
      void drainQueuedJobs();
    }, DRAIN_INTERVAL_MS);
    const healthTimer = setInterval(() => {
      void probeAllLocal();
    }, HEALTH_INTERVAL_MS);

    return () => {
      socket.off("NEW_PRINT_JOB", onNewJob);
      socket.off("PRINTER_TEST", handleTest);
      socket.off("STAFF_PERFORMANCE_PRINT", handleStaffPerformancePrint);
      socket.off("PRINTER_PROBE", handleProbe);
      socket.off("PRINTER_CONFIG_UPDATED", onPrinterConfigUpdated);
      socket.off("connect", drainQueuedJobs);
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(drainTimer);
      clearInterval(healthTimer);
    };
  }, [socket]);

  return null;
}
