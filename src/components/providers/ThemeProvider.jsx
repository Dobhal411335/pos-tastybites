"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  DEFAULT_COLOR_PALETTE,
  applyPaletteToDocument,
  clearPaletteFromDocument,
  sanitizePalette,
} from "@/lib/theme/colorPalette";
import { employeeFetch } from "@/lib/employeeFetch";

const ThemeContext = createContext({
  palette: DEFAULT_COLOR_PALETTE,
  presetId: "tasty-bites-classic",
  loading: false,
  applyAndSetTheme: () => {},
  refreshTheme: async () => {},
});

export function ThemeProvider({ children, mode = "admin", enabled = true }) {
  const [palette, setPalette] = useState(DEFAULT_COLOR_PALETTE);
  const [presetId, setPresetId] = useState("tasty-bites-classic");
  const [loading, setLoading] = useState(false);
  const applyToDocument = mode === "sales";

  const applyAndSetTheme = useCallback(
    (nextPalette, nextPresetId = "custom") => {
      const clean = sanitizePalette(nextPalette);
      setPalette(clean);
      setPresetId(nextPresetId);
      if (applyToDocument) {
        applyPaletteToDocument(clean, nextPresetId);
      } else {
        clearPaletteFromDocument();
      }
    },
    [applyToDocument]
  );

  const refreshTheme = useCallback(async () => {
    if (!enabled) return;
    if (!applyToDocument) {
      clearPaletteFromDocument();
      return;
    }
    setLoading(true);
    try {
      const fetcher = mode === "sales" ? employeeFetch : fetch;
      const res = await fetcher("/api/theme", { cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success && json?.data?.palette) {
        applyAndSetTheme(json.data.palette, json.data.presetId || "custom");
      }
    } catch {
      // keep defaults if theme endpoint fails
    } finally {
      setLoading(false);
    }
  }, [enabled, applyToDocument, mode, applyAndSetTheme]);

  useEffect(() => {
    if (!applyToDocument) {
      clearPaletteFromDocument();
      return undefined;
    }
    if (!enabled) return undefined;
    let active = true;
    const fetcher = mode === "sales" ? employeeFetch : fetch;

    fetcher("/api/theme", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        if (json?.success && json?.data?.palette) {
          applyAndSetTheme(json.data.palette, json.data.presetId || "custom");
        }
      })
      .catch(() => {
        // keep defaults if theme endpoint fails
      });

    return () => {
      active = false;
    };
  }, [enabled, applyToDocument, mode, applyAndSetTheme]);

  return (
    <ThemeContext.Provider
      value={{ palette, presetId, loading, applyAndSetTheme, refreshTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
