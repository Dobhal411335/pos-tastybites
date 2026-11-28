import { app } from 'electron';

/**
 * Desktop POS load URL and navigation allowlist.
 *
 * Development (unpackaged): http://localhost:3000/sales/login
 * Production (packaged):    https://sales.tastybitesrestaurant.com/sales/login
 *
 * Override anytime with ELECTRON_POS_URL (e.g. for staging).
 * Set ELECTRON_PRODUCTION_URL at build time to change the packaged default.
 */

const DEV_PORT = process.env.PORT || 3000;

const RAW_APP_NAME = '__APP_NAME_PLACEHOLDER__';
const RAW_APP_ID = '__APP_ID_PLACEHOLDER__';

export const APP_NAME = RAW_APP_NAME.startsWith('__')
  ? 'Tasty Bites POS'
  : RAW_APP_NAME;

export const APP_ID = RAW_APP_ID.startsWith('__')
  ? 'com.tastybites.pos'
  : RAW_APP_ID;

export const PRODUCTION_POS_URL =
  process.env.ELECTRON_PRODUCTION_URL ||
  '__PRODUCTION_URL_PLACEHOLDER__';

const DEV_POS_URL =
  process.env.ELECTRON_DEV_URL ||
  `http://localhost:${DEV_PORT}/sales/login`;

export function isPackagedApp() {
  return app.isPackaged;
}

export function getLoadUrl() {
  if (process.env.ELECTRON_POS_URL) {
    return process.env.ELECTRON_POS_URL;
  }
  return isPackagedApp() ? PRODUCTION_POS_URL : DEV_POS_URL;
}

/** Origins the main window may navigate to without opening externally. */
export function getAllowedOrigins(loadUrl) {
  const origins = new Set();
  try {
    origins.add(new URL(loadUrl).origin);
  } catch {
    // ignore invalid override
  }

  if (!isPackagedApp()) {
    origins.add(`http://localhost:${DEV_PORT}`);
    origins.add(`http://127.0.0.1:${DEV_PORT}`);
  }

  try {
    origins.add(new URL(PRODUCTION_POS_URL).origin);
  } catch {
    // ignore
  }

  return origins;
}

export function isAllowedNavigation(targetUrl, allowedOrigins) {
  try {
    const { origin, protocol } = new URL(targetUrl);
    if (protocol === 'file:' || protocol === 'about:') return true;
    return allowedOrigins.has(origin);
  } catch {
    return false;
  }
}







