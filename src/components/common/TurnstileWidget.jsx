"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

const TURNSTILE_SCRIPT_ID = "cf-turnstile-script";
const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptLoadPromise = null;

function loadTurnstileScript() {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptLoadPromise) return scriptLoadPromise;

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID);
    if (existing) {
      existing.addEventListener("load", () => resolve(window.turnstile));
      existing.addEventListener("error", () => {
        scriptLoadPromise = null;
        reject(new Error("Failed to load Cloudflare Turnstile"));
      });
      return;
    }

    const script = document.createElement("script");
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error("Failed to load Cloudflare Turnstile"));
    };
    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

/**
 * Reusable Cloudflare Turnstile ("I am not a robot") widget.
 * Reads `NEXT_PUBLIC_TURNSTILE_SITE_KEY` from env.
 * Increment `resetKey` to clear & reset the challenge after submission or error.
 */
export default function TurnstileWidget({
  onVerify,
  onExpire,
  onError,
  resetKey = 0,
  theme = "light",
  className = "",
}) {
  const siteKey = String(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "",
  ).trim();
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const callbacksRef = useRef({ onVerify, onExpire, onError });
  const [widgetState, setWidgetState] = useState({
    status: "idle", // "idle" | "verified" | "expired" | "error" | "load_error"
    errorCode: "",
    resetKey,
  });
  const [retryCount, setRetryCount] = useState(0);
  const resetKeyRef = useRef(resetKey);

  useEffect(() => {
    resetKeyRef.current = resetKey;
  }, [resetKey]);

  useEffect(() => {
    callbacksRef.current = { onVerify, onExpire, onError };
  }, [onVerify, onExpire, onError]);

  const handleRetry = useCallback(() => {
    setWidgetState({
      status: "idle",
      errorCode: "",
      resetKey: resetKeyRef.current,
    });
    callbacksRef.current.onVerify?.("");
    if (widgetIdRef.current !== null && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
        return;
      } catch {
        /* fall through to full re-render */
      }
    }
    setRetryCount((c) => c + 1);
  }, []);

  useEffect(() => {
    if (!siteKey) return undefined;
    let cancelled = false;

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !turnstile || !containerRef.current) return;
        if (widgetIdRef.current !== null) {
          try {
            turnstile.remove(widgetIdRef.current);
          } catch {
            /* ignore */
          }
          widgetIdRef.current = null;
        }
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme,
          callback: (token) => {
            setWidgetState({
              status: "verified",
              errorCode: "",
              resetKey: resetKeyRef.current,
            });
            callbacksRef.current.onVerify?.(token);
          },
          "expired-callback": () => {
            setWidgetState({
              status: "expired",
              errorCode: "",
              resetKey: resetKeyRef.current,
            });
            callbacksRef.current.onVerify?.("");
            callbacksRef.current.onExpire?.();
          },
          "error-callback": (code) => {
            const normalizedCode = code ? String(code) : "";
            setWidgetState({
              status: "error",
              errorCode: normalizedCode,
              resetKey: resetKeyRef.current,
            });
            callbacksRef.current.onVerify?.("");
            callbacksRef.current.onError?.(normalizedCode);
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setWidgetState({
            status: "load_error",
            errorCode: "",
            resetKey: resetKeyRef.current,
          });
          callbacksRef.current.onVerify?.("");
          callbacksRef.current.onError?.("script_load_failed");
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          /* ignore */
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, theme, retryCount]);

  useEffect(() => {
    if (resetKey === 0) return;
    if (widgetIdRef.current !== null && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        /* ignore */
      }
    }
    callbacksRef.current.onVerify?.("");
  }, [resetKey]);

  if (!siteKey) return null;

  const status = widgetState.resetKey === resetKey ? widgetState.status : "idle";
  const errorCode =
    widgetState.resetKey === resetKey ? widgetState.errorCode : "";

  return (
    <div className={`flex flex-col items-center gap-2 ${className}`}>
      <div ref={containerRef} />
      {status === "error" || status === "load_error" ? (
        <div
          role="alert"
          className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs text-amber-900"
        >
          <p className="font-medium">
            {status === "load_error"
              ? "Security check could not load. Please check your connection or disable ad blockers, then retry."
              : `Security check failed${errorCode ? ` (code ${errorCode})` : ""}. Try disabling VPN/ad blockers or switching networks, then retry.`}
          </p>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-1.5 inline-flex items-center justify-center rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 shadow-sm ring-1 ring-amber-300 transition-colors hover:bg-amber-100"
          >
            Retry verification
          </button>
        </div>
      ) : status === "expired" ? (
        <div className="w-full text-center text-xs text-[var(--customer-muted)]">
          Verification expired.{" "}
          <button
            type="button"
            onClick={handleRetry}
            className="font-semibold text-primary hover:underline"
          >
            Retry verification
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Helper for client forms: true if Turnstile site key is configured.
 */
export function isTurnstileClientEnabled() {
  return Boolean(String(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "").trim());
}
