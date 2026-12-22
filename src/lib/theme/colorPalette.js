export const DEFAULT_COLOR_PALETTE = {
  // Buttons & Brand
  primary: "#e06d26",
  primaryHover: "#c45a1a",
  primaryForeground: "#ffffff",
  secondary: "#0284c7",
  secondaryHover: "#0369a1",
  secondaryForeground: "#ffffff",
  destructive: "#dc2626",
  destructiveHover: "#b91c1c",
  destructiveForeground: "#ffffff",

  // Status
  success: "#059669",
  warning: "#d97706",

  // Backgrounds & Surfaces
  background: "#f8fafc",
  surface: "#ffffff",
  surfaceMuted: "#f4f4f5",
  headerBg: "#f7f6f3",
  sidebarBg: "#ffffff",

  // Text & Borders
  foreground: "#0f172a",
  mutedForeground: "#64748b",
  border: "#e4e4e7",
};

export const PALETTE_TOKEN_KEYS = Object.keys(DEFAULT_COLOR_PALETTE);

export const COLOR_PALETTE_PRESETS = [
  {
    id: "tasty-bites-classic",
    name: "Tasty Bites Classic",
    description: "Default warm orange, crisp blue prices, red actions on clean white-gray.",
    palette: { ...DEFAULT_COLOR_PALETTE },
  },
  {
    id: "bistro-charcoal-gold",
    name: "Bistro Charcoal & Gold",
    description: "Upscale dining aesthetic with warm gold CTA, slate actions, and ivory tint.",
    palette: {
      primary: "#b45309",
      primaryHover: "#92400e",
      primaryForeground: "#ffffff",
      secondary: "#334155",
      secondaryHover: "#1e293b",
      secondaryForeground: "#ffffff",
      destructive: "#be123c",
      destructiveHover: "#9f1239",
      destructiveForeground: "#ffffff",
      success: "#047857",
      warning: "#d97706",
      background: "#f7f5f0",
      surface: "#ffffff",
      surfaceMuted: "#efece6",
      headerBg: "#f3efe7",
      sidebarBg: "#ffffff",
      foreground: "#1c1917",
      mutedForeground: "#57534e",
      border: "#e5e0d8",
    },
  },
  {
    id: "ocean-seafood-blue",
    name: "Ocean Bistro Blue",
    description: "Fresh coastal blue primary, teal secondary, and cool white surfaces.",
    palette: {
      primary: "#0369a1",
      primaryHover: "#075985",
      primaryForeground: "#ffffff",
      secondary: "#0d9488",
      secondaryHover: "#0f766e",
      secondaryForeground: "#ffffff",
      destructive: "#dc2626",
      destructiveHover: "#b91c1c",
      destructiveForeground: "#ffffff",
      success: "#059669",
      warning: "#d97706",
      background: "#f4f8fb",
      surface: "#ffffff",
      surfaceMuted: "#eaf1f6",
      headerBg: "#eef5f9",
      sidebarBg: "#ffffff",
      foreground: "#0f172a",
      mutedForeground: "#475569",
      border: "#dbe6ee",
    },
  },
  {
    id: "fresh-cafe-sage",
    name: "Fresh Cafe Sage",
    description: "Calm botanical green with warm neutral backgrounds for cafes & healthy menus.",
    palette: {
      primary: "#15803d",
      primaryHover: "#166534",
      primaryForeground: "#ffffff",
      secondary: "#0284c7",
      secondaryHover: "#0369a1",
      secondaryForeground: "#ffffff",
      destructive: "#dc2626",
      destructiveHover: "#b91c1c",
      destructiveForeground: "#ffffff",
      success: "#059669",
      warning: "#ca8a04",
      background: "#f6f8f5",
      surface: "#ffffff",
      surfaceMuted: "#edf2ec",
      headerBg: "#f1f5f0",
      sidebarBg: "#ffffff",
      foreground: "#14211a",
      mutedForeground: "#526359",
      border: "#dce4db",
    },
  },
  {
    id: "modern-slate-coral",
    name: "Modern Slate & Coral",
    description: "High-contrast coral buttons paired with steel blue and crisp cool gray.",
    palette: {
      primary: "#e11d48",
      primaryHover: "#be123c",
      primaryForeground: "#ffffff",
      secondary: "#2563eb",
      secondaryHover: "#1d4ed8",
      secondaryForeground: "#ffffff",
      destructive: "#b91c1c",
      destructiveHover: "#991b1b",
      destructiveForeground: "#ffffff",
      success: "#059669",
      warning: "#d97706",
      background: "#f8fafc",
      surface: "#ffffff",
      surfaceMuted: "#f1f5f9",
      headerBg: "#f5f7fa",
      sidebarBg: "#ffffff",
      foreground: "#0f172a",
      mutedForeground: "#64748b",
      border: "#e2e8f0",
    },
  },
  {
    id: "royal-steakhouse",
    name: "Royal Steakhouse",
    description: "Rich burgundy primary with muted navy highlights and soft cream backgrounds.",
    palette: {
      primary: "#881337",
      primaryHover: "#6b0f2c",
      primaryForeground: "#ffffff",
      secondary: "#1e40af",
      secondaryHover: "#1e3a8a",
      secondaryForeground: "#ffffff",
      destructive: "#dc2626",
      destructiveHover: "#b91c1c",
      destructiveForeground: "#ffffff",
      success: "#047857",
      warning: "#b45309",
      background: "#faf7f5",
      surface: "#ffffff",
      surfaceMuted: "#f3eeeb",
      headerBg: "#f6f1ee",
      sidebarBg: "#ffffff",
      foreground: "#1f171a",
      mutedForeground: "#66585d",
      border: "#e6ddda",
    },
  },
];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value) {
  return HEX_COLOR_RE.test(String(value || "").trim());
}

export function normalizeHexColor(value, fallback) {
  const str = String(value || "").trim();
  if (HEX_COLOR_RE.test(str)) return str.toLowerCase();
  return fallback;
}

export function hexToSoftTint(hex, alpha = 0.1) {
  const clean = normalizeHexColor(hex, "#e06d26").slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function sanitizePalette(input = {}) {
  const next = {};
  for (const key of PALETTE_TOKEN_KEYS) {
    next[key] = normalizeHexColor(input?.[key], DEFAULT_COLOR_PALETTE[key]);
  }
  return next;
}

export function validatePalettePayload(input = {}) {
  if (!input || typeof input !== "object") {
    return { error: "Invalid palette payload" };
  }
  const palette = {};
  for (const key of PALETTE_TOKEN_KEYS) {
    const raw = input[key];
    if (raw === undefined || raw === null || raw === "") {
      palette[key] = DEFAULT_COLOR_PALETTE[key];
      continue;
    }
    if (!isValidHexColor(raw)) {
      return {
        error: `Invalid hex color for "${key}": expected format #RRGGBB`,
      };
    }
    palette[key] = String(raw).trim().toLowerCase();
  }
  return { palette };
}

export function paletteToCssVars(palette) {
  const p = sanitizePalette(palette);
  return {
    "--background": p.background,
    "--foreground": p.foreground,
    "--surface": p.surface,
    "--surface-muted": p.surfaceMuted,
    "--card": p.surface,
    "--card-foreground": p.foreground,
    "--popover": p.surface,
    "--popover-foreground": p.foreground,
    "--header-bg": p.headerBg,
    "--sidebar-bg": p.sidebarBg,
    "--primary": p.primary,
    "--primary-hover": p.primaryHover,
    "--primary-foreground": p.primaryForeground,
    "--primary-soft": hexToSoftTint(p.primary, 0.1),
    "--accent": p.primary,
    "--accent-hover": p.primaryHover,
    "--accent-foreground": p.primaryForeground,
    "--secondary": p.secondary,
    "--secondary-hover": p.secondaryHover,
    "--secondary-foreground": p.secondaryForeground,
    "--secondary-soft": hexToSoftTint(p.secondary, 0.1),
    "--destructive": p.destructive,
    "--destructive-hover": p.destructiveHover,
    "--destructive-foreground": p.destructiveForeground,
    "--destructive-soft": hexToSoftTint(p.destructive, 0.1),
    "--success": p.success,
    "--success-soft": hexToSoftTint(p.success, 0.12),
    "--warning": p.warning,
    "--warning-soft": hexToSoftTint(p.warning, 0.12),
    "--border": p.border,
    "--input": p.border,
    "--ring": p.primary,
    "--muted": p.surfaceMuted,
    "--muted-foreground": p.mutedForeground,
    "--ink": p.foreground,
  };
}

export function applyPaletteToDocument(palette) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const vars = paletteToCssVars(palette);
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }
}
