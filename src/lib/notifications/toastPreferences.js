const STORAGE_KEY_PREFIX = "tastybites_toasts_enabled_";
const CHANGE_EVENT = "tastybites:toasts-enabled-change";

export function getToastScopeFromPathname(pathname = "") {
  return String(pathname || "").startsWith("/admin") ? "admin" : "sales";
}

function getStorageKey(scope) {
  return `${STORAGE_KEY_PREFIX}${scope === "admin" ? "admin" : "sales"}`;
}

export function getToastsEnabled(scope = "sales") {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(getStorageKey(scope));
    if (raw === null) return true;
    return raw !== "false";
  } catch {
    return true;
  }
}

export function setToastsEnabled(scope = "sales", enabled = true) {
  const normalizedScope = scope === "admin" ? "admin" : "sales";
  const next = Boolean(enabled);
  if (typeof window === "undefined") return next;
  try {
    window.localStorage.setItem(getStorageKey(normalizedScope), String(next));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(
    new CustomEvent(CHANGE_EVENT, {
      detail: { scope: normalizedScope, enabled: next },
    })
  );
  return next;
}

export function subscribeToastsEnabled(scope = "sales", listener) {
  if (typeof window === "undefined" || typeof listener !== "function") {
    return () => {};
  }
  const normalizedScope = scope === "admin" ? "admin" : "sales";
  const key = getStorageKey(normalizedScope);

  const onCustom = (event) => {
    if (event?.detail?.scope === normalizedScope) {
      listener(Boolean(event.detail.enabled));
    }
  };
  const onStorage = (event) => {
    if (event.key === key) {
      listener(event.newValue !== "false");
    }
  };

  window.addEventListener(CHANGE_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}
