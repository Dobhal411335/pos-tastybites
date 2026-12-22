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

function adjustHexBrightness(hex, factor = 0.84) {
  const clean = String(hex || "#000000").trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#000000";
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function mixHex(hexA, hexB, weightB = 0.5) {
  const a = String(hexA || "#ffffff").trim().replace("#", "");
  const b = String(hexB || "#000000").trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(a) || !/^[0-9a-fA-F]{6}$/.test(b)) return "#e4e4e7";
  const ch = (i) =>
    Math.max(
      0,
      Math.min(
        255,
        Math.round(
          parseInt(a.slice(i, i + 2), 16) * (1 - weightB) +
            parseInt(b.slice(i, i + 2), 16) * weightB
        )
      )
    )
      .toString(16)
      .padStart(2, "0");
  return `#${ch(0)}${ch(2)}${ch(4)}`;
}

function contrastText(hex) {
  const clean = String(hex || "#000000").trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#ffffff";
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.68 ? "#1f2937" : "#ffffff";
}

function createPreset({
  id,
  name,
  description,
  primary,
  secondary,
  accent,
  background,
  surface = "#ffffff",
  foreground,
  destructive = "#dc2626",
  success = "#059669",
  warning = "#d97706",
}) {
  const p = primary.toLowerCase();
  const s = secondary.toLowerCase();
  const bg = background.toLowerCase();
  const surf = surface.toLowerCase();
  const fg = foreground.toLowerCase();
  const acc = (accent || background).toLowerCase();
  return {
    id,
    name,
    description,
    palette: {
      primary: p,
      primaryHover: adjustHexBrightness(p, 0.82),
      primaryForeground: contrastText(p),
      secondary: s,
      secondaryHover: adjustHexBrightness(s, 0.82),
      secondaryForeground: contrastText(s),
      destructive: destructive.toLowerCase(),
      destructiveHover: adjustHexBrightness(destructive, 0.82),
      destructiveForeground: "#ffffff",
      success: success.toLowerCase(),
      warning: warning.toLowerCase(),
      background: bg,
      surface: surf,
      surfaceMuted: mixHex(bg, acc, 0.35),
      headerBg: mixHex(bg, surf, 0.35),
      sidebarBg: surf,
      foreground: fg,
      mutedForeground: mixHex(fg, bg, 0.48),
      border: mixHex(bg, fg, 0.14),
    },
  };
}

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

  // ── Luxury Light Themes (Extracted from Image 1) ──
  createPreset({
    id: "champagne-luxury",
    name: "Champagne Luxury",
    description: "Warm ivory & gold with dark espresso primary.",
    primary: "#4A3B32",
    secondary: "#C5A059",
    accent: "#E8D3A7",
    background: "#FAF6EE",
    surface: "#FFFFFF",
    foreground: "#2D231C",
  }),
  createPreset({
    id: "rosewood-brass",
    name: "Rosewood & Brass",
    description: "Rich burgundy & brass on blush alabaster.",
    primary: "#581C26",
    secondary: "#B58D53",
    accent: "#E9D2B5",
    background: "#FBF6F3",
    surface: "#FFFFFF",
    foreground: "#2C1318",
  }),
  createPreset({
    id: "sage-cashmere",
    name: "Sage & Cashmere",
    description: "Quiet luxury sage with soft olive & warm cashmere.",
    primary: "#2E4534",
    secondary: "#8F9E82",
    accent: "#DCD8C5",
    background: "#F6F8F3",
    surface: "#FFFFFF",
    foreground: "#1E2820",
  }),
  createPreset({
    id: "parisian-silk",
    name: "Parisian Silk",
    description: "French blue & cream with slate blue accents.",
    primary: "#1E3A54",
    secondary: "#7F9DB7",
    accent: "#E2C9B3",
    background: "#F4F6F9",
    surface: "#FFFFFF",
    foreground: "#142232",
  }),
  createPreset({
    id: "artisan-ochre",
    name: "Artisan Ochre",
    description: "Terracotta & linen with warm ochre highlights.",
    primary: "#7E3E26",
    secondary: "#C48E58",
    accent: "#EBD2B8",
    background: "#FAF5F0",
    surface: "#FFFFFF",
    foreground: "#3A2118",
  }),
  createPreset({
    id: "imperial-jade",
    name: "Imperial Jade",
    description: "Emerald & gilded gold on mist pearl.",
    primary: "#123E2E",
    secondary: "#A38C52",
    accent: "#DDD0A3",
    background: "#F4F7F4",
    surface: "#FFFFFF",
    foreground: "#10241D",
  }),
  createPreset({
    id: "truffle-pearl",
    name: "Truffle & Pearl",
    description: "Warm taupe & oyster with rich truffle primary.",
    primary: "#453630",
    secondary: "#A89083",
    accent: "#DFD3C3",
    background: "#F7F5F2",
    surface: "#FFFFFF",
    foreground: "#231C1A",
  }),
  createPreset({
    id: "royal-plum",
    name: "Royal Plum",
    description: "Deep aubergine & gold on pale lavender cream.",
    primary: "#3C1C35",
    secondary: "#967086",
    accent: "#E9D2BA",
    background: "#F9F4F6",
    surface: "#FFFFFF",
    foreground: "#22101E",
  }),
  createPreset({
    id: "desert-alabaster",
    name: "Desert Alabaster",
    description: "Warm clay & sand with soft apricot cream.",
    primary: "#6E3B29",
    secondary: "#BF8D6E",
    accent: "#EED1B6",
    background: "#FAF6F2",
    surface: "#FFFFFF",
    foreground: "#331C13",
  }),
  createPreset({
    id: "midnight-sapphire",
    name: "Midnight Sapphire",
    description: "Rich indigo & champagne on ice cream blue.",
    primary: "#14213D",
    secondary: "#A28258",
    accent: "#E5D5C1",
    background: "#F3F5F9",
    surface: "#FFFFFF",
    foreground: "#101827",
  }),

  // ── POS 6-Color System Themes (Extracted from Images 2 & 3) ──
  createPreset({
    id: "royal-classic",
    name: "Royal Classic",
    description: "Deep navy with classic gold secondary.",
    primary: "#172B50",
    secondary: "#D6A63C",
    accent: "#F5E7CE",
    background: "#F8F6F0",
    surface: "#FFFFFF",
    foreground: "#263348",
  }),
  createPreset({
    id: "ocean-breeze",
    name: "Ocean Breeze",
    description: "Teal cyan primary with vibrant coral secondary.",
    primary: "#087E83",
    secondary: "#F16B50",
    accent: "#9EDBCB",
    background: "#F5F8F6",
    surface: "#FFFFFF",
    foreground: "#263B3B",
  }),
  createPreset({
    id: "golden-luxe",
    name: "Golden Luxe",
    description: "Warm gold primary with roasted brown accents.",
    primary: "#C58B25",
    secondary: "#8A4E27",
    accent: "#F3D29B",
    background: "#FBF7EF",
    surface: "#FFFFFF",
    foreground: "#493725",
  }),
  createPreset({
    id: "forest-elegance",
    name: "Forest Elegance",
    description: "Olive green primary with muted sage highlights.",
    primary: "#526B3C",
    secondary: "#A5B982",
    accent: "#E7D9B5",
    background: "#F7F8F2",
    surface: "#FFFFFF",
    foreground: "#303C2B",
  }),
  createPreset({
    id: "lavender-charm",
    name: "Lavender Charm",
    description: "Deep amethyst primary with soft lavender & blush.",
    primary: "#76518F",
    secondary: "#BCA5D7",
    accent: "#EFA5B5",
    background: "#F8F5FA",
    surface: "#FFFFFF",
    foreground: "#393044",
  }),
  createPreset({
    id: "sunset-delight",
    name: "Sunset Delight",
    description: "Deep vermilion with warm tangerine secondary.",
    primary: "#C94B27",
    secondary: "#F07842",
    accent: "#F5C18B",
    background: "#FCF6F0",
    surface: "#FFFFFF",
    foreground: "#49342A",
  }),
  createPreset({
    id: "sky-serenity",
    name: "Sky Serenity",
    description: "Sky blue primary with airy aqua accents.",
    primary: "#397DB5",
    secondary: "#8DC7E9",
    accent: "#A6D9D2",
    background: "#F4F8FB",
    surface: "#FFFFFF",
    foreground: "#293B4C",
  }),
  createPreset({
    id: "blush-delight",
    name: "Blush Delight",
    description: "Dusty rose primary with warm peach cream.",
    primary: "#D66D75",
    secondary: "#F3A5A8",
    accent: "#F5D3B7",
    background: "#FBF6F4",
    surface: "#FFFFFF",
    foreground: "#49343B",
  }),
  createPreset({
    id: "emerald-grace",
    name: "Emerald Grace",
    description: "Deep emerald primary with mint & soft gold.",
    primary: "#08745F",
    secondary: "#70B9A1",
    accent: "#D8B56A",
    background: "#F3F8F5",
    surface: "#FFFFFF",
    foreground: "#263C35",
  }),
  createPreset({
    id: "modern-charcoal",
    name: "Modern Charcoal",
    description: "Charcoal slate primary with cool gray & amber gold.",
    primary: "#34383B",
    secondary: "#A6A8A9",
    accent: "#D8A33B",
    background: "#F5F5F3",
    surface: "#FFFFFF",
    foreground: "#292929",
  }),

  // ── POS Hardware Combination Themes ──
  {
    id: "white-classic-blue",
    name: "White & Classic Blue",
    description: "Crisp white surface, classic blue primary, silver borders on soft slate.",
    palette: {
      primary: "#1e56a0",
      primaryHover: "#16427a",
      primaryForeground: "#ffffff",
      secondary: "#475569",
      secondaryHover: "#334155",
      secondaryForeground: "#ffffff",
      destructive: "#dc2626",
      destructiveHover: "#b91c1c",
      destructiveForeground: "#ffffff",
      success: "#059669",
      warning: "#d97706",
      background: "#f4f6f9",
      surface: "#ffffff",
      surfaceMuted: "#eceff4",
      headerBg: "#f4f6f9",
      sidebarBg: "#ffffff",
      foreground: "#0f172a",
      mutedForeground: "#64748b",
      border: "#d9d9d9",
    },
  },
  {
    id: "stealth-black-amber",
    name: "Stealth Black & Amber",
    description: "Matte black dark mode with amber gold actions, charcoal surfaces, and warm gray text.",
    palette: {
      primary: "#ff9f1c",
      primaryHover: "#e0880d",
      primaryForeground: "#111111",
      secondary: "#2a2a2a",
      secondaryHover: "#3a3a3a",
      secondaryForeground: "#f5f5f7",
      destructive: "#ef4444",
      destructiveHover: "#dc2626",
      destructiveForeground: "#ffffff",
      success: "#10b981",
      warning: "#ff9f1c",
      background: "#111111",
      surface: "#1c1c1e",
      surfaceMuted: "#2a2a2a",
      headerBg: "#161618",
      sidebarBg: "#18181a",
      foreground: "#f5f5f7",
      mutedForeground: "#8e8e93",
      border: "#2a2a2a",
    },
  },
  {
    id: "sand-forest-green",
    name: "Sand & Forest Green",
    description: "Warm sand ivory with forest green primary, olive drab secondary, and champagne accents.",
    palette: {
      primary: "#1b4332",
      primaryHover: "#133024",
      primaryForeground: "#ffffff",
      secondary: "#4d6a53",
      secondaryHover: "#3c5441",
      secondaryForeground: "#ffffff",
      destructive: "#b91c1c",
      destructiveHover: "#991b1b",
      destructiveForeground: "#ffffff",
      success: "#1b4332",
      warning: "#d4af37",
      background: "#f5ebe0",
      surface: "#fffcf8",
      surfaceMuted: "#ece0d1",
      headerBg: "#f1e4d6",
      sidebarBg: "#faf4ec",
      foreground: "#1c2620",
      mutedForeground: "#5a6359",
      border: "#dfd2c2",
    },
  },
  {
    id: "deep-navy-coral",
    name: "Deep Navy & Coral",
    description: "Deep navy dark mode with coral orange actions, gunmetal borders, and soft ice blue text.",
    palette: {
      primary: "#ff6b6b",
      primaryHover: "#e85555",
      primaryForeground: "#ffffff",
      secondary: "#3a4750",
      secondaryHover: "#4a5964",
      secondaryForeground: "#e3f2fd",
      destructive: "#ef4444",
      destructiveHover: "#dc2626",
      destructiveForeground: "#ffffff",
      success: "#2dd4bf",
      warning: "#fbbf24",
      background: "#0b192c",
      surface: "#132338",
      surfaceMuted: "#1d3048",
      headerBg: "#0e1e33",
      sidebarBg: "#102034",
      foreground: "#e3f2fd",
      mutedForeground: "#90a8c3",
      border: "#3a4750",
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
