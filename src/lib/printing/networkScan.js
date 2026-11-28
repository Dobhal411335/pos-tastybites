/**
 * Client-side LAN printer discovery for Sales web.
 * Uses Electron IPC when available, otherwise the local print-bridge /scan API.
 * Browsers alone cannot open raw TCP :9100 sockets.
 */

const DEFAULT_BRIDGE =
  (typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_PRINT_BRIDGE_URL) ||
  "http://127.0.0.1:9105";

export function subnetPrefixFromHost(host) {
  const trimmed = String(host || "").trim();
  const m = trimmed.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/);
  return m ? m[1] : null;
}

export function isElectronDesktop() {
  return (
    typeof window !== "undefined" && Boolean(window.electronPOS?.isDesktop)
  );
}

function hasElectronScan() {
  return (
    isElectronDesktop() &&
    typeof window.electronPOS?.scanSubnet === "function"
  );
}

export async function getLocalSubnets() {
  if (
    isElectronDesktop() &&
    typeof window.electronPOS?.getLocalSubnets === "function"
  ) {
    try {
      const res = await window.electronPOS.getLocalSubnets();
      if (res?.success && Array.isArray(res.subnets)) {
        return res.subnets;
      }
    } catch {
      // fall through
    }
  }
  return [];
}

/**
 * List Windows USB / system printers via Electron IPC first,
 * falling back to the local print-bridge /printers endpoint.
 * @returns {Promise<{ source: "electron" | "bridge", printers: Array<{ name: string, status?: string }> }>}
 */
export async function listUsbPrinters({ bridgeUrl = DEFAULT_BRIDGE } = {}) {
  if (
    isElectronDesktop() &&
    typeof window.electronPOS?.listUsbPrinters === "function"
  ) {
    const result = await window.electronPOS.listUsbPrinters();
    if (result?.success) {
      return {
        source: "electron",
        printers: Array.isArray(result.printers) ? result.printers : [],
      };
    }
    throw new Error(result?.error || "Failed to list Windows printers");
  }

  const res = await fetch(`${bridgeUrl.replace(/\/$/, "")}/printers`, {
    method: "GET",
    mode: "cors",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(
      "Print bridge not running — start it or use Desktop POS to list USB printers.",
    );
  }
  const list = await res.json();
  return {
    source: "bridge",
    printers: Array.isArray(list) ? list : [],
  };
}

/**
 * Scan paired/available Bluetooth devices on Windows Electron.
 * @returns {Promise<Array<{ name: string, address: string, status?: string, connected?: boolean }>>}
 */
export async function scanBluetoothPrinters() {
  if (
    isElectronDesktop() &&
    typeof window.electronPOS?.scanBluetooth === "function"
  ) {
    const result = await window.electronPOS.scanBluetooth();
    if (!result?.success) {
      throw new Error(result?.error || "Bluetooth scan failed");
    }
    return Array.isArray(result.devices) ? result.devices : [];
  }
  throw new Error(
    "Bluetooth scanning on Windows requires the Desktop POS app. In a browser, enter the MAC address manually or pair from the Android POS tablet.",
  );
}

/**
 * @returns {Promise<{ host: string, port: number }[]>}
 */
export async function scanSubnetForPrinters({
  subnetPrefix,
  port = 9100,
  bridgeUrl = DEFAULT_BRIDGE,
} = {}) {
  const prefix = String(subnetPrefix || "")
    .trim()
    .replace(/\.$/, "");
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(prefix)) {
    throw new Error("Subnet must look like 192.168.1");
  }

  if (hasElectronScan()) {
    const result = await window.electronPOS.scanSubnet({
      subnetPrefix: prefix,
      port: Number(port) || 9100,
    });
    if (!result?.success) {
      throw new Error(result?.error || "Electron subnet scan failed");
    }
    return Array.isArray(result.printers) ? result.printers : [];
  }

  const res = await fetch(`${bridgeUrl.replace(/\/$/, "")}/scan`, {
    method: "POST",
    mode: "cors",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      subnetPrefix: prefix,
      port: Number(port) || 9100,
    }),
  });
  if (!res.ok) {
    throw new Error(
      "LAN scan needs the desktop POS app or a running local print bridge.",
    );
  }
  const json = await res.json();
  if (!json?.success) {
    throw new Error(json?.error || "Subnet scan failed");
  }
  return Array.isArray(json.printers) ? json.printers : [];
}

export function canScanLanPrinters() {
  return hasElectronScan() || Boolean(DEFAULT_BRIDGE);
}
