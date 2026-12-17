import net from 'net';
import os from 'os';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { ipcMain } from 'electron';

const execFileAsync = promisify(execFile);

const IPV4_RE =
  /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$/;
const HOSTNAME_RE = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

const PRINT_TIMEOUT_MS = 15000;

function validatePrintTarget({ host, port }) {
  const trimmedHost = String(host || '').trim();
  if (!trimmedHost) {
    throw new Error('Printer host is required');
  }
  if (!IPV4_RE.test(trimmedHost) && !HOSTNAME_RE.test(trimmedHost)) {
    throw new Error('Invalid printer host');
  }
  const numericPort = Number(port) || 9100;
  if (numericPort < 1 || numericPort > 65535) {
    throw new Error('Invalid printer port');
  }
  return { host: trimmedHost, port: numericPort };
}

function sendRawToPrinter(host, port, data) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(result);
    };

    socket.setTimeout(PRINT_TIMEOUT_MS);

    socket.on('timeout', () => {
      finish(new Error(`Printer connection timed out (${host}:${port})`));
    });

    socket.on('error', (err) => {
      finish(new Error(err?.message || 'Printer connection failed'));
    });

    socket.connect(port, host, () => {
      socket.write(Buffer.from(data), (writeErr) => {
        if (writeErr) {
          finish(new Error(writeErr.message || 'Failed to write to printer'));
          return;
        }
        socket.end();
        finish(null, { success: true, host, port });
      });
    });
  });
}

const PROBE_TIMEOUT_MS = 5000;

function probePrinter(host, port) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(result);
    };

    socket.setTimeout(PROBE_TIMEOUT_MS);

    socket.on('timeout', () => {
      finish(new Error(`Printer connection timed out (${host}:${port})`));
    });

    socket.on('error', (err) => {
      finish(new Error(err?.message || 'Printer connection failed'));
    });

    socket.connect(port, host, () => {
      finish(null, { success: true, host, port });
    });
  });
}

function probePrinterQuick(host, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));
    socket.connect(port, host, () => finish(true));
  });
}

async function scanSubnet(payload = {}) {
  const prefix = String(payload.subnetPrefix || '')
    .trim()
    .replace(/\.$/, '');
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(prefix)) {
    throw new Error('Subnet must look like 192.168.1');
  }

  const port = Number(payload.port) || 9100;
  const fromHost = Math.max(1, Number(payload.fromHost) || 1);
  const toHost = Math.min(254, Number(payload.toHost) || 254);
  const concurrency = Math.max(1, Math.min(48, Number(payload.concurrency) || 32));
  const timeoutMs = Math.max(150, Number(payload.timeoutMs) || 400);

  const hosts = [];
  for (let i = fromHost; i <= toHost; i += 1) {
    hosts.push(`${prefix}.${i}`);
  }

  const found = [];
  const queue = [...hosts];

  const worker = async () => {
    while (queue.length) {
      const host = queue.shift();
      if (!host) return;
      const ok = await probePrinterQuick(host, port, timeoutMs);
      if (ok) found.push({ host, port });
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  found.sort((a, b) => {
    const aa = Number(a.host.split('.').pop() || 0);
    const bb = Number(b.host.split('.').pop() || 0);
    return aa - bb;
  });
  return found;
}

function getLocalSubnets() {
  const ifaces = os.networkInterfaces();
  const prefixes = [];
  for (const entries of Object.values(ifaces)) {
    for (const info of entries || []) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        const parts = info.address.split('.');
        if (parts.length === 4) {
          const prefix = `${parts[0]}.${parts[1]}.${parts[2]}`;
          if (!prefixes.includes(prefix)) prefixes.push(prefix);
        }
      }
    }
  }
  return prefixes;
}

async function listWindowsPrinters() {
  if (process.platform !== 'win32') return [];
  const script = `
$ErrorActionPreference = 'Stop'
Get-Printer | ForEach-Object {
  $status = 'available'
  if ($_.PrinterStatus -and $_.PrinterStatus -ne 'Normal') {
    $status = $_.PrinterStatus.ToString().ToLower()
  }
  [PSCustomObject]@{ name = $_.Name; status = $status; portName = $_.PortName; driverName = $_.DriverName }
} | ConvertTo-Json -Compress
`.trim();

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
  );

  const trimmed = String(stdout || '').trim();
  if (!trimmed) return [];

  const parsed = JSON.parse(trimmed);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list
    .filter((p) => p?.name && !String(p.status || '').toLowerCase().includes('pendingdeletion'))
    .map((p) => ({
      name: String(p.name),
      status: String(p.status || 'available').toLowerCase(),
      portName: p.portName ? String(p.portName) : '',
      driverName: p.driverName ? String(p.driverName) : '',
    }));
}

const USB_WORKER_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class RawPrinterHelper {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
  [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);
  public static void SendBytes(string printerName, byte[] bytes) {
    IntPtr hPrinter;
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
      throw new Exception("OpenPrinter failed for " + printerName + " (Win32=" + Marshal.GetLastWin32Error() + ")");
    }
    try {
      DOCINFOA di = new DOCINFOA();
      di.pDocName = "TastyBitesESC POS";
      di.pDataType = "RAW";
      if (!StartDocPrinter(hPrinter, 1, di)) {
        throw new Exception("StartDocPrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")");
      }
      try {
        if (!StartPagePrinter(hPrinter)) {
          throw new Exception("StartPagePrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")");
        }
        try {
          IntPtr p = Marshal.AllocHGlobal(bytes.Length);
          try {
            Marshal.Copy(bytes, 0, p, bytes.Length);
            int written;
            if (!WritePrinter(hPrinter, p, bytes.Length, out written)) {
              throw new Exception("WritePrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")");
            }
            if (written != bytes.Length) {
              throw new Exception("WritePrinter wrote " + written + " of " + bytes.Length + " bytes");
            }
          } finally {
            Marshal.FreeHGlobal(p);
          }
        } finally {
          EndPagePrinter(hPrinter);
        }
      } finally {
        EndDocPrinter(hPrinter);
      }
    } finally {
      ClosePrinter(hPrinter);
    }
  }
}
"@
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
while (($line = [Console]::In.ReadLine()) -ne $null) {
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  try {
    $req = $line | ConvertFrom-Json
    $bytes = [Convert]::FromBase64String([string]$req.base64)
    [RawPrinterHelper]::SendBytes([string]$req.printerName, $bytes)
    ([PSCustomObject]@{ ok = $true; printerName = [string]$req.printerName } | ConvertTo-Json -Compress)
  } catch {
    ([PSCustomObject]@{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress)
  }
}
`.trim();

let usbWorkerProc = null;
let usbWorkerBuffer = '';
let usbPending = null;
let usbQueue = Promise.resolve();

function resetUsbWorker(reason) {
  if (usbPending) {
    const { reject, timer } = usbPending;
    usbPending = null;
    clearTimeout(timer);
    reject(new Error(reason || 'Windows print worker exited'));
  }
  if (usbWorkerProc) {
    try {
      usbWorkerProc.kill();
    } catch {
      // ignore
    }
    usbWorkerProc = null;
  }
  usbWorkerBuffer = '';
}

function getUsbWorker() {
  if (usbWorkerProc && !usbWorkerProc.killed && usbWorkerProc.exitCode === null) {
    return usbWorkerProc;
  }
  usbWorkerBuffer = '';
  const proc = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', USB_WORKER_SCRIPT],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] },
  );
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    usbWorkerBuffer += chunk;
    let idx;
    while ((idx = usbWorkerBuffer.indexOf('\n')) !== -1) {
      const line = usbWorkerBuffer.slice(0, idx).trim();
      usbWorkerBuffer = usbWorkerBuffer.slice(idx + 1);
      if (!line || !usbPending) continue;
      const { resolve, reject, timer } = usbPending;
      usbPending = null;
      clearTimeout(timer);
      try {
        resolve(JSON.parse(line));
      } catch {
        reject(new Error(line));
      }
    }
  });
  proc.stderr.setEncoding('utf8');
  proc.stderr.on('data', (chunk) => {
    const errText = String(chunk || '').trim();
    if (errText && usbPending) {
      const { reject, timer } = usbPending;
      usbPending = null;
      clearTimeout(timer);
      reject(new Error(errText));
    }
  });
  proc.on('exit', (code) => {
    if (usbWorkerProc === proc) {
      usbWorkerProc = null;
    }
    resetUsbWorker(`Windows print worker exited (code ${code ?? '?'})`);
  });
  usbWorkerProc = proc;
  return proc;
}

function sendRawToWindowsPrinter(printerName, dataBuffer) {
  if (process.platform !== 'win32') {
    return Promise.reject(new Error('Windows USB printing is only supported on Windows'));
  }
  const name = String(printerName || '').trim();
  if (!name) {
    return Promise.reject(new Error('systemPrinterName is required'));
  }
  if (!Buffer.isBuffer(dataBuffer) || dataBuffer.length === 0) {
    return Promise.reject(new Error('Print data is empty'));
  }

  const run = async () => {
    const proc = getUsbWorker();
    const res = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        resetUsbWorker('Windows USB print timed out');
      }, PRINT_TIMEOUT_MS);
      usbPending = { resolve, reject, timer };
      const payload = JSON.stringify({
        printerName: name,
        base64: dataBuffer.toString('base64'),
      });
      proc.stdin.write(`${payload}\n`, 'utf8');
    });

    if (!res?.ok) {
      const msg = String(res?.error || 'RAW print failed');
      if (msg.includes('Win32=1905')) {
        throw new Error(
          `Windows printer "${name}" is deleted or pending deletion (Win32=1905). Restart Print Spooler or remove the stale queue, then click Refresh USB list and select the active printer.`,
        );
      }
      throw new Error(msg);
    }
    return { success: true, printerName: res.printerName || name };
  };

  const next = usbQueue.then(run, run);
  usbQueue = next.catch(() => {});
  return next;
}

async function scanBluetoothDevices() {
  if (process.platform !== 'win32') return [];
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$devices = @()
Get-PnpDevice -Class Bluetooth | ForEach-Object {
  $id = $_.InstanceId
  if ($id -match 'DEV_([0-9A-Fa-f]{12})') {
    $raw = $matches[1].ToUpper()
    $mac = ($raw -replace '(.{2})(?=.)', '$1:')
    $devices += [PSCustomObject]@{
      name = if ($_.FriendlyName) { $_.FriendlyName } else { "Bluetooth Device ($mac)" }
      address = $mac
      status = $_.Status
      connected = ($_.Status -eq 'OK')
    }
  }
}
$devices | Sort-Object address -Unique | ConvertTo-Json -Compress
`.trim();

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
  );

  const trimmed = String(stdout || '').trim();
  if (!trimmed) return [];

  const parsed = JSON.parse(trimmed);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list
    .filter((d) => d?.address)
    .map((d) => ({
      name: String(d.name || d.address),
      address: String(d.address).toUpperCase(),
      status: String(d.status || 'Unknown'),
      connected: Boolean(d.connected),
    }));
}

export function registerPrintIpc() {
  if (process.platform === 'win32') {
    setTimeout(() => {
      try {
        getUsbWorker();
      } catch {
        // ignore pre-warm errors
      }
    }, 2000);
  }

  ipcMain.handle('pos:print-raw', async (_event, payload) => {
    try {
      const { host, port } = validatePrintTarget(payload || {});
      const dataBase64 = payload?.dataBase64;

      if (!dataBase64 || typeof dataBase64 !== 'string') {
        throw new Error('Print data is required');
      }

      const buffer = Buffer.from(dataBase64, 'base64');
      if (!buffer.length) {
        throw new Error('Print data is empty');
      }

      const result = await sendRawToPrinter(host, port, buffer);
      return { success: true, ...result };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Print failed',
      };
    }
  });

  ipcMain.handle('pos:print-usb', async (_event, payload) => {
    try {
      const systemPrinterName = String(payload?.systemPrinterName || '').trim();
      const dataBase64 = payload?.dataBase64;
      if (!systemPrinterName) {
        throw new Error('systemPrinterName is required');
      }
      if (!dataBase64 || typeof dataBase64 !== 'string') {
        throw new Error('Print data is required');
      }
      const buffer = Buffer.from(dataBase64, 'base64');
      if (!buffer.length) {
        throw new Error('Print data is empty');
      }
      const result = await sendRawToWindowsPrinter(systemPrinterName, buffer);
      return { success: true, ...result };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'USB print failed',
      };
    }
  });

  ipcMain.handle('pos:list-usb-printers', async () => {
    try {
      const printers = await listWindowsPrinters();
      return { success: true, printers };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Failed to list Windows printers',
        printers: [],
      };
    }
  });

  ipcMain.handle('pos:scan-bluetooth', async () => {
    try {
      const devices = await scanBluetoothDevices();
      return { success: true, devices };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Bluetooth scan failed',
        devices: [],
      };
    }
  });

  ipcMain.handle('pos:get-local-subnets', async () => {
    try {
      return { success: true, subnets: getLocalSubnets() };
    } catch (err) {
      return { success: false, subnets: [], error: err?.message };
    }
  });

  ipcMain.handle('pos:probe-printer', async (_event, payload) => {
    try {
      if (payload?.systemPrinterName && !payload?.host) {
        const printers = await listWindowsPrinters();
        const found = printers.find(
          (p) => p.name.toLowerCase() === String(payload.systemPrinterName).trim().toLowerCase(),
        );
        if (!found) {
          return {
            success: false,
            error: `Windows printer "${payload.systemPrinterName}" not found`,
          };
        }
        const offline = found.status.includes('offline') || found.status.includes('error');
        if (offline) {
          return {
            success: false,
            error: `Windows printer status: ${found.status}`,
          };
        }
        return { success: true, printerName: found.name, status: found.status };
      }

      const { host, port } = validatePrintTarget(payload || {});
      const result = await probePrinter(host, port);
      return { success: true, ...result };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Probe failed',
      };
    }
  });

  ipcMain.handle('pos:scan-subnet', async (_event, payload) => {
    try {
      const printers = await scanSubnet(payload || {});
      return { success: true, printers };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Subnet scan failed',
        printers: [],
      };
    }
  });
}
