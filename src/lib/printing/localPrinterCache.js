const PRINTERS_CACHE_KEY = "tb_sales_printers_cache";
const INSTANT_PRINT_KEY = "tb_electron_instant_print";
export const PRINTERS_UPDATED_EVENT = "tb:printers-updated";

/**
 * Read cached printer configurations from localStorage on the client PC.
 */
export function getCachedPrinters() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PRINTERS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Persist printer configurations locally so Electron doesn't have to poll Mumbai.
 */
export function setCachedPrinters(printers) {
  if (typeof window === "undefined") return;
  try {
    const list = Array.isArray(printers) ? printers : [];
    window.localStorage.setItem(PRINTERS_CACHE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota / storage errors
  }
}

/**
 * Persist and broadcast printer list updates within the current window.
 */
export function notifyPrintersUpdated(printers) {
  if (Array.isArray(printers)) {
    setCachedPrinters(printers);
  }
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent(PRINTERS_UPDATED_EVENT, {
        detail: Array.isArray(printers) ? printers : null,
      }),
    );
  } catch {
    // ignore
  }
}

/**
 * Whether this Windows terminal should print immediately on NEW_PRINT_JOB
 * without waiting for a server-side claim round-trip (single print station mode).
 */
export function getInstantPrintMode() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(INSTANT_PRINT_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Toggle single-terminal instant local print mode on this Windows PC.
 */
export function setInstantPrintMode(enabled) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(INSTANT_PRINT_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}
