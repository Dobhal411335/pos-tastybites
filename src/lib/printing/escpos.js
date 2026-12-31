/**
 * ESC/POS byte builder for thermal printers (KPC307-UEWB / Font A).
 * Default 80mm ≈ 576-dot → 48 cols. Narrower paperWidthMm uses fewer columns.
 *
 * Layouts must match the React receipt templates:
 *   - KitchenOrderTicket.jsx
 *   - BarReceipt.jsx
 *   - CustomerReceipt.jsx
 *
 * Used by Electron print agent (browser). Mirrored in print-bridge/src/escpos.js —
 * keep both files in sync. USB runtime uses the print-bridge copy.
 */

import {
  filterItemsBySeat,
  filterItemsBySeats,
  filterItemsBySplitRefs,
  proportionalOrderTotalsForItems,
  resolveSplitReceiptItemFilter,
  resolveSplitReceiptSeatFilter,
} from "@/lib/orders/seatHelpers";
import { formatReceiptDateTimeInRestaurantTz } from "@/lib/restaurantTime";

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/** Printable columns for Font A on 576-dot (≈80mm) paper */
const WIDTH = 48;

/** Active layout width for the ticket currently being built */
let activeWidth = WIDTH;

/** Active command protocol for the ticket currently being built ("ESCPOS" | "STAR") */
let activeProtocol = "ESCPOS";

const STAR_MODEL_RE = /\b(star|tsp\s*100|tsp\s*143|tsp\s*650|tsp\s*700|sp\s*700)/i;

/**
 * Determine whether to emit ESC/POS or Star Line Mode (StarPRNT / TSP100) bytes.
 * Honors an explicit `protocol`, otherwise auto-detects from printer/system name.
 */
export function detectPrinterProtocol(info = {}) {
  const raw = String(info?.protocol || "").trim().toUpperCase();
  if (raw === "STAR" || raw === "STARLINE" || raw === "STARPRNT") return "STAR";
  if (raw === "ESCPOS" || raw === "ESC/POS") return "ESCPOS";
  const label = [
    info?.name,
    info?.printerName,
    info?.systemPrinterName,
    info?.model,
  ]
    .filter(Boolean)
    .join(" ");
  if (label && STAR_MODEL_RE.test(label)) return "STAR";
  return "ESCPOS";
}

function withPrinterProtocol(info, fn) {
  const prev = activeProtocol;
  activeProtocol = detectPrinterProtocol(info);
  try {
    return fn();
  } finally {
    activeProtocol = prev;
  }
}

/** Map saved paperWidthMm → Font A columns (≈12 dots/char). */
export function colsForPaperWidthMm(mm) {
  const n = Number(mm);
  if (n === 58) return 32;
  if (n === 72) return 40;
  if (n === 78) return 46;
  return 48;
}

function withPaperWidthMm(mm, fn) {
  const prev = activeWidth;
  activeWidth = colsForPaperWidthMm(mm);
  try {
    return fn();
  } finally {
    activeWidth = prev;
  }
}

function encoder() {
  const chunks = [];
  const isStar = activeProtocol === "STAR";
  let isBold = false;
  let isFontB = false;
  let widthScale = 1;
  let heightScale = 1;

  const applyEscStyle = (target) => {
    if (isStar) return;
    const mode =
      (isFontB ? 0x01 : 0) |
      (isBold ? 0x08 : 0) |
      (heightScale > 1 ? 0x10 : 0) |
      (widthScale > 1 ? 0x20 : 0);
    target.raw([ESC, 0x21, mode]);
  };

  return {
    init() {
      isBold = false;
      isFontB = false;
      widthScale = 1;
      heightScale = 1;
      this.raw([ESC, 0x40]);
      if (isStar) {
        // Star Line Mode (TSP100 / StarPRNT): avoid ESC r, GS L, GS W which break parsing
        this.raw([ESC, 0x1d, 0x61, 0x00]); // Left align
        return this;
      }
      // Explicitly select Black (color 0) on two-color impact printers (e.g. TM-U220 / SP700)
      this.raw([ESC, 0x72, 0x00]);
      // Explicitly select Font A; skip thermal-only GS L/W on 72mm/impact printers
      this.raw([ESC, 0x4d, 0x00]);
      if (activeWidth > 40) {
        this.raw([GS, 0x4c, 0x00, 0x00]);
        const dots = activeWidth * 12; // 48 cols * 12 = 576 dots (80mm), 32 * 12 = 384 (58mm)
        this.raw([GS, 0x57, dots & 0xff, (dots >> 8) & 0xff]);
      }
      return this;
    },
    text(str) {
      chunks.push(new TextEncoder().encode(String(str)));
      return this;
    },
    raw(bytes) {
      chunks.push(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      return this;
    },
    line(str = "") {
      this.text(str);
      this.raw([LF]);
      return this;
    },
    align(mode) {
      if (isStar) {
        // Star Line Mode alignment: ESC GS a n (0=left, 1=center, 2=right)
        this.raw([ESC, 0x1d, 0x61, mode & 0x03]);
      } else {
        this.raw([ESC, 0x61, mode]);
      }
      return this;
    },
    font(mode = 0) {
      isFontB = mode === 1 || String(mode).toUpperCase() === "B";
      if (isStar) {
        // Star Line Mode: ESC P = 15-dot condensed/Font B, ESC M = 12-dot standard/Font A
        this.raw([ESC, isFontB ? 0x50 : 0x4d]);
      } else {
        this.raw([ESC, 0x4d, isFontB ? 1 : 0]);
        applyEscStyle(this);
      }
      return this;
    },
    bold(on = true) {
      isBold = Boolean(on);
      if (isStar) {
        // Star Line Mode: ESC E = emphasized ON (no param), ESC F = emphasized OFF
        this.raw([ESC, isBold ? 0x45 : 0x46]);
      } else {
        this.raw([ESC, 0x45, isBold ? 1 : 0]);
        applyEscStyle(this);
      }
      return this;
    },
    size(width = 1, height = 1) {
      widthScale = Math.max(1, Math.min(8, width));
      heightScale = Math.max(1, Math.min(8, height));
      if (isStar) {
        // Star Line Mode: ESC i n1 n2 (n1=height-1, n2=width-1)
        const h = Math.max(0, Math.min(7, heightScale - 1));
        const w = Math.max(0, Math.min(7, widthScale - 1));
        this.raw([ESC, 0x69, h, w]);
        return this;
      }
      // ESC ! works on both 9-wire impact (e.g. Star SP700) and thermal printers for 1x/2x
      applyEscStyle(this);
      if (widthScale > 2 || heightScale > 2) {
        const n = ((widthScale - 1) << 4) | (heightScale - 1);
        this.raw([GS, 0x21, n]);
      }
      return this;
    },
    resetStyle() {
      this.font(0).size(1, 1).bold(false).align(0);
      return this;
    },
    cut() {
      if (isStar) {
        // Star Line Mode: ESC d 3 = feed to cut position and partial cut
        this.raw([ESC, 0x64, 0x03]);
      } else {
        // GS V 66 0: feed paper to cutting position and cut (supported on ESC/POS thermal + SP700)
        this.raw([GS, 0x56, 0x42, 0x00]);
      }
      return this;
    },
    toUint8Array() {
      const total = chunks.reduce((sum, c) => sum + c.length, 0);
      const out = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
      }
      return out;
    },
    toBase64() {
      const bytes = this.toUint8Array();
      if (typeof Buffer !== "undefined") {
        return Buffer.from(bytes).toString("base64");
      }
      let binary = "";
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    },
  };
}

function divider(char = "-", width = activeWidth) {
  const safeWidth = width > 42 ? 42 : width;
  return char.repeat(safeWidth);
}

/** Keep thermal output ASCII-safe (avoids CP437 garbage like "Ca" from UTF-8 ellipsis). */
function toPrinterText(str) {
  return String(str ?? "")
    .replace(/\u2026/g, "...")
    .replace(/[×✕✖⨯]/g, "x")
    .replace(/[–—−]/g, "-")
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[^\x20-\x7E\n]/g, "");
}

function money(n, opts = {}) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "$0.00";
  const abs = Math.abs(v).toFixed(2);
  if (opts.signed) {
    return v < 0 ? `-$${abs}` : v > 0 ? `$${abs}` : `$${abs}`;
  }
  if (v < 0) return `-$${abs}`;
  return `$${abs}`;
}

function formatTwoColumnLine(label, value, width = activeWidth) {
  const l = toPrinterText(label);
  const r = toPrinterText(value);
  if (l.length + r.length >= width) {
    const maxL = Math.max(1, width - r.length - 1);
    const trimmed =
      l.length > maxL ? `${l.slice(0, Math.max(1, maxL - 3))}...` : l;
    const spaces = Math.max(1, width - trimmed.length - r.length);
    return `${trimmed}${" ".repeat(spaces)}${r}`;
  }
  const spaces = Math.max(1, width - l.length - r.length);
  return `${l}${" ".repeat(spaces)}${r}`;
}

/** Wrap long lines instead of truncating with unicode ellipsis. */
function wrapText(text, width = activeWidth) {
  const s = toPrinterText(text).trim();
  if (!s) return [];
  if (s.length <= width) return [s];
  const lines = [];
  let remaining = s;
  while (remaining.length > width) {
    let breakAt = remaining.lastIndexOf(" ", width);
    if (breakAt < Math.floor(width / 2)) breakAt = width;
    lines.push(remaining.slice(0, breakAt).trimEnd());
    remaining = remaining.slice(breakAt).trimStart();
  }
  if (remaining) lines.push(remaining);
  return lines;
}

function writeWrapped(e, text, width = activeWidth) {
  for (const line of wrapText(text, width)) e.line(line);
}

function formatSentAt(dateLike) {
  const d = dateLike ? new Date(dateLike) : new Date();
  if (Number.isNaN(d.getTime())) {
    return toPrinterText(formatReceiptDateTimeInRestaurantTz(new Date()));
  }
  return toPrinterText(formatReceiptDateTimeInRestaurantTz(d));
}

function isDirectSaleOrder(order) {
  const source = order?.source;
  return source === "WALK_IN" || source === "TAKEAWAY" || source === "STAFF";
}

function shouldShowTable(order) {
  return Boolean(order?.tableNo) && !isDirectSaleOrder(order);
}

/** Mirrors getOrderTypeLabel from orderDisplay.js */
function getOrderTypeLabel(order) {
  const source = order?.source || "POS";
  if (source === "WALK_IN" || source === "TAKEAWAY") return "Takeaway";
  if (source === "STAFF") return "Staff";
  if (source === "ONLINE") return "Online";
  if (order?.tableSession || order?.tableNo) return "Dine-in";
  return "Takeaway";
}

function stripFloorSuffix(value) {
  const text = String(value ?? "").trim();
  const separator = text.lastIndexOf(" · ");
  if (separator === -1) return { tables: text, floor: "" };
  return {
    tables: text.slice(0, separator).trim(),
    floor: text.slice(separator + 3).trim(),
  };
}

function normalizeTableToken(value) {
  return String(value ?? "")
    .trim()
    .replace(/^(tables?|tbl)\s+/i, "")
    .trim();
}

function joinTableNumbers(numbers) {
  const tokens = [];
  for (const value of numbers || []) {
    const raw = String(value ?? "").trim();
    if (!raw) continue;
    const { tables } = stripFloorSuffix(raw);
    for (const part of tables.split(/\s*,\s*/)) {
      const token = normalizeTableToken(part);
      if (token) tokens.push(token);
    }
  }
  const unique = [...new Set(tokens)];
  unique.sort((a, b) => {
    const na = parseInt(String(a).replace(/\D/g, ""), 10);
    const nb = parseInt(String(b).replace(/\D/g, ""), 10);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return String(a).localeCompare(String(b), undefined, { numeric: true });
  });
  return unique.join(", ");
}

function formatTableNumbersWithFloor(tableNo, floorName) {
  const parsed = stripFloorSuffix(tableNo);
  const numbers = joinTableNumbers([parsed.tables || tableNo]);
  const floor = String(floorName || parsed.floor || "").trim();
  if (!numbers) return floor;
  if (!floor) return numbers;
  if (numbers.toLowerCase().includes(floor.toLowerCase())) return numbers;
  return `${numbers}.${floor}`;
}

function formatTableLocation(tableNo, floorName) {
  const body = formatTableNumbersWithFloor(tableNo, floorName);
  if (!body) return "";
  if (/^tables?\b/i.test(body)) {
    return body.replace(/^tables?\b/i, "Table");
  }
  const numbers = joinTableNumbers([tableNo]);
  if (!numbers) return body;
  return `Table ${body}`;
}

function resolveFloorName(job, order) {
  return (
    job?.metadata?.floorName ||
    order?.floorName ||
    order?.floor?.name ||
    null
  );
}

function resolveTableNo(job, order) {
  return job?.metadata?.tableNo || order?.tableNo || null;
}

/** Seat section marker: optional dashed rule + "SEAT 1:" then items */
function writeSeatBanner(
  e,
  label,
  { blankBefore = false, dividerBefore = true } = {},
) {
  if (blankBefore) e.line("");
  if (dividerBefore) e.line(divider("-"));
  e.bold(true)
    .line(`${toPrinterText(String(label || "TABLE").toUpperCase())}:`)
    .bold(false);
}

function isOfferItem(item) {
  if (!item) return false;
  if (item.isOffer) return true;
  return /^offers?$/i.test(String(item.category || ""));
}

function cleanList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((value) => String(value).trim()).filter(Boolean);
}

/** Accept legacy string or `{ name, price, qty }` selection entries. */
function formatSelectionSubForPrint(entry) {
  if (entry == null) return null;
  if (typeof entry === "string" || typeof entry === "number") {
    const text = String(entry).trim();
    if (!text) return null;
    const match = text.match(/^(.*?)(?:\s*[×xX*]\s*(\d+))\s*$/);
    const name = match?.[1] ? String(match[1]).trim() : text;
    const qty = match?.[2]
      ? Math.max(1, Math.floor(Number(match[2]) || 1))
      : 1;
    const label = qty > 1 ? `${name} ×${qty}` : name;
    return { label, price: 0 };
  }
  if (typeof entry === "object") {
    const name = String(entry.name || entry.label || "").trim();
    if (!name) return null;
    const rawQty = Number(entry.qty);
    const qty = Number.isFinite(rawQty)
      ? Math.max(1, Math.floor(rawQty))
      : 1;
    const unitPrice = Math.round((Number(entry.price) || 0) * 100) / 100;
    const linePrice = Math.round(unitPrice * qty * 100) / 100;
    const label = qty > 1 ? `${name} ×${qty}` : name;
    const subOption = String(entry.subOption || "").trim();
    return {
      label,
      price: linePrice > 0 ? linePrice : 0,
      ...(subOption ? { subOption } : {}),
    };
  }
  return null;
}

function selectionSubsForPrint(list) {
  if (!Array.isArray(list)) return [];
  return list.map(formatSelectionSubForPrint).filter(Boolean);
}

function isStyleOption(opt, preparationStyle) {
  const value = String(opt || "").trim();
  const lower = value.toLowerCase();
  if (lower.startsWith("style:")) return true;
  if (
    preparationStyle &&
    lower === String(preparationStyle).trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

function isStandaloneExtraLine(item) {
  return /^extra$/i.test(String(item?.size || ""));
}

function isRedundantStandaloneExtraOption(item, opt) {
  if (!isStandaloneExtraLine(item)) return false;
  const itemName = String(item?.name || "").trim();
  if (!itemName) return false;
  const label = String(opt || "").trim();
  if (!label) return false;
  if (label.toLowerCase() === itemName.toLowerCase()) return true;
  const escaped = itemName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^(?:addons|extras)\\s*:\\s*${escaped}$`, "i").test(label);
}

/**
 * Mirrors getReceiptModifierLines from productChoices.js (custom extras separate).
 * Returns `{ text, price? }` so bills can right-align amounts; KOT uses text only.
 */
function getReceiptModifierLines(
  item,
  {
    includeSubOptions = false,
    includeGroupNames = true,
    includeDressingOptions = false,
    paidOnly = false,
  } = {},
) {
  const lines = [];
  const push = (text, price) => {
    const row = { text: String(text || "") };
    if (Number(price) > 0) row.price = Number(price);
    lines.push(row);
  };
  // Extra addon lines: title is the addon name — skip prep style under the line.
  const isExtra = isStandaloneExtraLine(item);
  const style = String(item?.preparationStyle || "").trim();
  if (style && !isExtra && !paidOnly) push(`+ ${style}`);

  if (isOfferItem(item)) {
    const inclusions = cleanList(item?.inclusions);
    const choices = cleanList(item?.choices);
    const drinks = cleanList(item?.drinks);
    if (inclusions.length) push(`Includes: ${inclusions.join(", ")}`);
    if (choices.length) push(`Choices: ${choices.join(", ")}`);
    if (drinks.length) push(`Drinks: ${drinks.join(", ")}`);
    if (lines.length > (style && !isExtra && !paidOnly ? 1 : 0)) return lines;

    for (const opt of item?.options || []) {
      const text = String(opt || "").trim();
      if (/^(includes|choices|drinks)\s*:/i.test(text)) push(text);
    }
    return lines;
  }

  if (!paidOnly && Array.isArray(item?.customDataSelections)) {
    for (const group of item.customDataSelections) {
      const name = String(group?.name || "").trim();
      const subs = cleanList(group?.subChoices);
      if (!subs.length) continue;
      if (includeGroupNames && name) push(`${name}:`);
      for (const sub of subs) push(`  • ${sub}`);
    }
  }
  if (Array.isArray(item?.choiceSelections)) {
    for (const group of item.choiceSelections) {
      const name = String(group?.name || "").trim();
      const rawSubs = selectionSubsForPrint(group?.subChoices);
      const subs = paidOnly
        ? rawSubs.filter((sub) => Number(sub.price) > 0)
        : rawSubs;
      if (!subs.length) continue;
      if (includeGroupNames && name) push(`${name}:`);
      for (const sub of subs) {
        const label = sub.subOption
          ? `${sub.label} (${sub.subOption})`
          : sub.label;
        push(`  • ${label}`, sub.price);
      }
    }
  }
  if (Array.isArray(item?.addonChoiceSelections)) {
    for (const group of item.addonChoiceSelections) {
      const name = String(group?.name || "").trim();
      const rawSubs = selectionSubsForPrint(group?.subChoices);
      const subs = paidOnly
        ? rawSubs.filter((sub) => Number(sub.price) > 0)
        : rawSubs;
      if (!subs.length) continue;
      if (includeGroupNames && name) push(`${name}:`);
      for (const sub of subs) {
        const label = sub.subOption
          ? `${sub.label} (${sub.subOption})`
          : sub.label;
        push(`  • ${label}`, sub.price);
      }
    }
  }
  if (includeDressingOptions && Array.isArray(item?.dressingSelections)) {
    for (const group of item.dressingSelections) {
      const options = Array.isArray(group?.options) ? group.options : [];
      const nonEmpty = options.filter(
        (opt) =>
          String(opt?.name || "").trim() &&
          (!paidOnly || Number(opt?.price) > 0),
      );
      if (!nonEmpty.length) continue;
      for (const opt of nonEmpty) {
        const visibleSubs = cleanList(opt.subOptions).filter(
          (sub) => !/^with\s+butter$/i.test(String(sub || "").trim()),
        );
        const optName = String(opt.name).trim();
        const label =
          visibleSubs.length > 0
            ? `${optName} (${visibleSubs.join(", ")})`
            : optName;
        push(label, Number(opt.price) > 0 ? Number(opt.price) : 0);
      }
    }
  }
  for (const opt of item?.options || []) {
    if (isStyleOption(opt, item?.preparationStyle)) continue;
    if (isRedundantStandaloneExtraOption(item, opt)) continue;
    const label = String(opt || "").trim();
    if (label) push(`+ ${label}`);
  }
  return lines;
}

/** Custom extras as left/right rows so bill printers can right-align amount. */
function getCustomExtraPrintRows(item) {
  if (!Array.isArray(item?.customExtras)) return [];
  const rows = [];
  for (const extra of item.customExtras) {
    const label = String(extra?.name || "").trim();
    if (!label) continue;
    const unitPrice = Number(extra?.price);
    const rawQty = Number(extra?.qty);
    const qty = Number.isFinite(rawQty)
      ? Math.min(99, Math.max(1, Math.floor(rawQty)))
      : 1;
    const linePrice =
      Number.isFinite(unitPrice) && unitPrice >= 0
        ? Math.round(unitPrice * qty * 100) / 100
        : NaN;
    const qtySuffix = qty > 1 ? ` ×${qty}` : "";
    rows.push({
      left: `+ ${label}${qtySuffix}`,
      right:
        Number.isFinite(linePrice) && linePrice >= 0
          ? `+$${linePrice.toFixed(2)}`
          : null,
    });
  }
  return rows;
}

function choiceGroupsUnitTotal(list) {
  if (!Array.isArray(list)) return 0;
  return selectionSubsForPrint(
    list.flatMap((group) =>
      Array.isArray(group?.subChoices) ? group.subChoices : [],
    ),
  ).reduce((sum, sub) => sum + (Number(sub.price) || 0), 0);
}

function dressingSelectionsUnitTotalForPrint(list) {
  if (!Array.isArray(list)) return 0;
  return list.reduce((sum, group) => {
    const options = Array.isArray(group?.options) ? group.options : [];
    return (
      sum +
      options.reduce((optSum, opt) => {
        const price = Number(opt?.price);
        return optSum + (String(opt?.name || "").trim() && Number.isFinite(price) && price > 0 ? price : 0);
      }, 0)
    );
  }, 0);
}

function itemLineTotalForPrint(item) {
  const qty = Math.max(0, Number(item?.qty ?? item?.quantity) || 0);
  const unit =
    (Number(item?.price) || 0) +
    customExtrasUnitTotal(item?.customExtras) +
    choiceGroupsUnitTotal(item?.choiceSelections) +
    dressingSelectionsUnitTotalForPrint(item?.dressingSelections);
  // Addon nested choice prices are absolute (qty already on each option)
  return (
    unit * qty + choiceGroupsUnitTotal(item?.addonChoiceSelections)
  );
}

function customExtrasUnitTotal(list) {
  if (!Array.isArray(list)) return 0;
  return list.reduce((sum, entry) => {
    const price = Number(entry?.price);
    if (!String(entry?.name || "").trim() || !Number.isFinite(price) || price < 0) {
      return sum;
    }
    const rawQty = Number(entry?.qty);
    const qty = Number.isFinite(rawQty)
      ? Math.min(99, Math.max(1, Math.floor(rawQty)))
      : 1;
    return sum + price * qty;
  }, 0);
}

function buildTicketItemName(item, { includeSeats = false } = {}) {
  const parts = [];
  if (item.productCode) parts.push(String(item.productCode).trim());
  parts.push(item.name || item.productName || "Item");
  let name = parts.filter(Boolean).join(" ");
  if (item.size && item.size !== "Standard") {
    name += ` (${item.size})`;
  }
  if (includeSeats) {
    const seatBits = [];
    if (item.seat != null && item.seat !== "") seatBits.push(item.seat);
    else if (item.seatNumber != null && item.seatNumber !== "") {
      seatBits.push(item.seatNumber);
    }
    if (Array.isArray(item.seats)) {
      item.seats.filter(Boolean).forEach((s) => seatBits.push(s));
    }
    if (seatBits.length) {
      name += ` (${seatBits
        .map((s) => {
          const raw = String(s);
          if (/^table$/i.test(raw)) return "Table";
          return `S${raw.replace(/^S/i, "")}`;
        })
        .join(", ")})`;
    }
  }
  return toPrinterText(name);
}

function formatKotTableOnly(rawTableNo, rawFloorName) {
  let cleaned = String(rawTableNo ?? "").trim();
  if (!cleaned) return "";
  if (rawFloorName) {
    const escaped = String(rawFloorName)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (escaped) {
      cleaned = cleaned.replace(
        new RegExp(`\\s*[.·]\\s*${escaped}`, "gi"),
        "",
      );
    }
  }
  const nums = joinTableNumbers([cleaned.split(".")[0]]);
  return nums ? `Table ${nums}` : "";
}

function formatKotPartyOnly(rawParty, rawFloorName) {
  let text = String(rawParty ?? "").trim();
  if (!text) return "";
  if (rawFloorName) {
    const escaped = String(rawFloorName)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (escaped) {
      text = text.replace(new RegExp(`\\s*[.·]\\s*${escaped}`, "gi"), "");
    }
  }
  text = text.replace(
    /(^|\b)(Table\s+[0-9A-Za-z,\s-]+?)\s*\.\s*(?!\d+\s*guests?\b)[^.·]+/gi,
    "$1$2",
  );
  return text.replace(/\s{2,}/g, " ").trim();
}

function groupOrderItemsForPrint(
  items = [],
  { includeSeatInKey = true } = {},
) {
  const groups = [];
  const byKey = new Map();

  (Array.isArray(items) ? items : []).forEach((item, idx) => {
    const productId = String(item?.menuItemId || item?.id || "").trim();
    if (isOfferItem(item) || !productId) {
      groups.push({ type: "single", item, idx });
      return;
    }
    const rawSeat = item?.seatNumber ?? item?.seat;
    const seatNum =
      rawSeat != null &&
      rawSeat !== "" &&
      rawSeat !== "table" &&
      !/^table$/i.test(String(rawSeat))
        ? Number(rawSeat)
        : NaN;
    const seatKey =
      includeSeatInKey && Number.isFinite(seatNum) && seatNum >= 1
        ? String(Math.floor(seatNum))
        : "table";
    const groupKey = includeSeatInKey
      ? `grp:${seatKey}:${productId}`
      : `grp:${productId}`;
    const existing = byKey.get(groupKey);
    if (existing) {
      existing.items.push(item);
    } else {
      const entry = { type: "group", key: groupKey, productId, items: [item], idx };
      byKey.set(groupKey, entry);
      groups.push(entry);
    }
  });

  const out = [];
  for (const entry of groups) {
    if (entry.type !== "group") {
      out.push(entry);
      continue;
    }
    const mainItems = entry.items.filter((it) => !isStandaloneExtraLine(it));
    const extraItems = entry.items.filter((it) => isStandaloneExtraLine(it));
    if (entry.items.length === 1 || mainItems.length === 0) {
      entry.items.forEach((it, subIdx) =>
        out.push({ type: "single", item: it, idx: entry.idx + subIdx }),
      );
      continue;
    }
    const code = String(mainItems[0]?.productCode || "").trim();
    const name = String(
      mainItems[0]?.name || mainItems[0]?.productName || "Item",
    ).trim();
    out.push({
      ...entry,
      mainItems,
      extraItems,
      header: code ? `${code} ${name}` : name,
    });
  }
  return out;
}

function writeTicketItem(
  e,
  item,
  {
    qtySep = "x",
    includeSeats = false,
    itemWidthScale = 1,
    itemHeightScale = 1,
    itemFontB = false,
    includeSubOptions = false,
  } = {},
) {
  const qty = item.qty ?? item.quantity ?? 1;
  const effectiveCols = Math.min(activeWidth, 42);
  const wrapCols = itemFontB
    ? Math.max(12, Math.floor((effectiveCols * 12) / (9 * itemWidthScale)))
    : Math.max(12, Math.floor(effectiveCols / itemWidthScale));
  const hasVariantSize = Boolean(item.size) && !isOfferItem(item);

  if (hasVariantSize) {
    const headerParts = [];
    if (item.productCode) headerParts.push(String(item.productCode).trim());
    headerParts.push(item.name || item.productName || "Item");
    const headerName = toPrinterText(headerParts.filter(Boolean).join(" "));
    const seatSuffix = (() => {
      if (!includeSeats) return "";
      const seatBits = [];
      if (item.seat != null && item.seat !== "") seatBits.push(item.seat);
      else if (item.seatNumber != null && item.seatNumber !== "") {
        seatBits.push(item.seatNumber);
      }
      if (Array.isArray(item.seats)) {
        item.seats.filter(Boolean).forEach((s) => seatBits.push(s));
      }
      if (!seatBits.length) return "";
      return ` (${seatBits
        .map((s) => {
          const raw = String(s);
          if (/^table$/i.test(raw)) return "Table";
          return `S${raw.replace(/^S/i, "")}`;
        })
        .join(", ")})`;
    })();

    if (itemFontB) e.font(1);
    e.size(itemWidthScale, itemHeightScale).bold(true);
    writeWrapped(e, headerName, wrapCols);
    if (itemFontB) e.font(0);
    if (itemWidthScale !== 1 || itemHeightScale !== 1) {
      e.size(1, itemHeightScale);
    }
    writeWrapped(e, `${qty} ${qtySep} ${toPrinterText(item.size)}${seatSuffix}`);
    e.bold(false);
  } else {
    const name = buildTicketItemName(item, { includeSeats });
    if (itemFontB) e.font(1);
    e.size(itemWidthScale, itemHeightScale).bold(true);
    writeWrapped(e, `${qty} ${qtySep} ${name}`, wrapCols);
    if (itemFontB) e.font(0);
    e.bold(false);
    if (itemWidthScale !== 1 || itemHeightScale !== 1) {
      e.size(1, itemHeightScale);
    }
  }
  if (item.course) {
    writeWrapped(e, `       Course: ${item.course}`);
  }
  for (const line of getReceiptModifierLines(item, {
    includeSubOptions,
    includeDressingOptions: true,
  })) {
    writeWrapped(e, `       ${line.text}`);
  }
  // KOT/bar: custom extras show name + price (choice options stay name-only)
  for (const row of getCustomExtraPrintRows(item)) {
    if (row.right) {
      e.line(formatTwoColumnLine(`       ${row.left}`, row.right));
    } else {
      writeWrapped(e, `       ${row.left}`);
    }
  }
  if (item.notes || item.specialInstructions) {
    writeWrapped(
      e,
      `       Note: ${toPrinterText(item.notes || item.specialInstructions)}`,
    );
  }
}

/** Legacy export — wraps long names instead of unicode truncation. */
function formatKotItemLine(name, qty, width = activeWidth) {
  const left = `${qty}x  ${name || "Item"}`;
  const lines = wrapText(left, width);
  return lines[0] || left;
}

function formatReceiptItemLine(name, qty, unitPrice, width = activeWidth) {
  const lineTotal = (Number(unitPrice) || 0) * (Number(qty) || 1);
  const right = money(lineTotal);
  const left = Number(qty) > 1 ? `${qty} x ${name || "Item"}` : `${name || "Item"}`;
  return formatTwoColumnLine(left, right, width);
}

function writeReceiptItem(e, item) {
  const qty = item.qty ?? 1;
  const name = buildTicketItemName(item);
  const left =
    Number(qty) > 1 ? `${qty} x ${name}` : name;
  const right = money(itemLineTotalForPrint(item));
  const first = formatTwoColumnLine(left, right);
  // If name was truncated for the price column, print remainder on next lines
  const maxLeft = activeWidth - right.length - 1;
  if (toPrinterText(left).length > maxLeft) {
    e.line(first);
    const overflow = toPrinterText(left).slice(maxLeft - 3);
    writeWrapped(e, overflow);
  } else {
    e.line(first);
  }
  for (const line of getReceiptModifierLines(item, {
    includeGroupNames: false,
    includeDressingOptions: true,
    paidOnly: true,
  })) {
    if (Number(line.price) > 0) {
      e.line(
        formatTwoColumnLine(
          `   ${line.text}`,
          `+$${Number(line.price).toFixed(2)}`,
        ),
      );
    } else {
      writeWrapped(e, `   ${line.text}`);
    }
  }
  // Right-align custom-extra amount under AMOUNT column (not inline after name)
  for (const row of getCustomExtraPrintRows(item)) {
    if (row.right) {
      e.line(formatTwoColumnLine(`   ${row.left}`, row.right));
    } else {
      writeWrapped(e, `   ${row.left}`);
    }
  }
  if (item.notes || item.specialInstructions) {
    writeWrapped(
      e,
      `   Note: ${toPrinterText(item.notes || item.specialInstructions)}`,
    );
  }
}

function writeGroupedTicketItem(
  e,
  entry,
  {
    qtySep = "x",
    includeSeats = false,
    itemWidthScale = 1,
    itemHeightScale = 1,
    itemFontB = false,
    includeSubOptions = false,
  } = {},
) {
  const effectiveCols = Math.min(activeWidth, 42);
  const wrapCols = itemFontB
    ? Math.max(12, Math.floor((effectiveCols * 12) / (9 * itemWidthScale)))
    : Math.max(12, Math.floor(effectiveCols / itemWidthScale));

  const writeHeader = () => {
    if (itemFontB) e.font(1);
    e.size(itemWidthScale, itemHeightScale).bold(true);
    writeWrapped(e, entry.header, wrapCols);
    if (itemFontB) e.font(0);
    e.bold(false);
    if (itemWidthScale !== 1 || itemHeightScale !== 1) {
      e.size(1, itemHeightScale);
    }
  };

  const writeSubLine = (item, isExtra) => {
    const qty = item.qty ?? item.quantity ?? 1;
    const rawName = isExtra
      ? item.name || item.productName || "Extra"
      : item.size || "Standard";
    const seatSuffix =
      includeSeats && item.seatNumber != null && item.seatNumber !== ""
        ? ` (S${String(item.seatNumber).replace(/^S/i, "")})`
        : "";
    const prefix = isExtra ? `  + ${qty} ${qtySep} ` : `${qty} ${qtySep} `;
    e.bold(true);
    writeWrapped(e, `${prefix}${toPrinterText(rawName)}${seatSuffix}`);
    e.bold(false);
    if (item.course) {
      writeWrapped(e, `       Course: ${item.course}`);
    }
    for (const line of getReceiptModifierLines(item, {
      includeSubOptions,
      includeDressingOptions: true,
    })) {
      writeWrapped(e, `       ${line.text}`);
    }
    for (const row of getCustomExtraPrintRows(item)) {
      if (row.right) {
        e.line(formatTwoColumnLine(`       ${row.left}`, row.right));
      } else {
        writeWrapped(e, `       ${row.left}`);
      }
    }
    if (item.notes || item.specialInstructions) {
      writeWrapped(
        e,
        `       Note: ${toPrinterText(item.notes || item.specialInstructions)}`,
      );
    }
  };

  const mainSectionIds = new Set(
    entry.mainItems.map((m) => m.groupSectionId).filter(Boolean),
  );
  const extrasBySection = new Map();
  const unlinkedExtras = [];
  for (const ex of entry.extraItems) {
    const secId = ex.groupSectionId;
    if (secId && mainSectionIds.has(secId)) {
      if (!extrasBySection.has(secId)) extrasBySection.set(secId, []);
      extrasBySection.get(secId).push(ex);
    } else {
      unlinkedExtras.push(ex);
    }
  }

  entry.mainItems.forEach((it, idx) => {
    if (idx > 0) e.line("  ---");
    writeHeader();
    writeSubLine(it, false);
    const linked = it.groupSectionId
      ? extrasBySection.get(it.groupSectionId) || []
      : [];
    if (linked.length > 0) {
      for (const ex of linked) writeSubLine(ex, true);
    }
  });
  if (unlinkedExtras.length > 0) {
    if (entry.mainItems.length > 0) e.line("  ---");
    writeHeader();
    for (const it of unlinkedExtras) writeSubLine(it, true);
  }
}

function writeGroupedReceiptItem(e, entry) {
  const groupTotal = [...entry.mainItems, ...entry.extraItems].reduce(
    (sum, it) => sum + itemLineTotalForPrint(it),
    0,
  );
  const mainSectionIds = new Set(
    entry.mainItems.map((m) => m.groupSectionId).filter(Boolean),
  );
  const extrasBySection = new Map();
  const unlinkedExtras = [];
  for (const ex of entry.extraItems) {
    const secId = ex.groupSectionId;
    if (secId && mainSectionIds.has(secId)) {
      if (!extrasBySection.has(secId)) extrasBySection.set(secId, []);
      extrasBySection.get(secId).push(ex);
    } else {
      unlinkedExtras.push(ex);
    }
  }

  e.bold(true);
  e.line(formatTwoColumnLine(entry.header, money(groupTotal)));
  e.bold(false);

  const writeSubReceipt = (item, isExtra, overrideRight = null) => {
    const qty = item.qty ?? 1;
    const rawName = isExtra
      ? item.name || item.productName || "Extra"
      : item.size || "Standard";
    if (!isExtra) {
      const right = money(
        overrideRight != null ? overrideRight : itemLineTotalForPrint(item),
      );
      e.line(formatTwoColumnLine(`  ${qty} x ${rawName}`, right));
    } else {
      const leftBase =
        qty > 1 ? `  + ${qty} x ${rawName}` : `  + ${rawName}`;
      const right = money(itemLineTotalForPrint(item));
      e.line(formatTwoColumnLine(leftBase, right));
    }
    for (const line of getReceiptModifierLines(item, {
      includeGroupNames: false,
      includeDressingOptions: true,
      paidOnly: true,
    })) {
      if (Number(line.price) > 0) {
        e.line(
          formatTwoColumnLine(
            `     ${line.text}`,
            `+$${Number(line.price).toFixed(2)}`,
          ),
        );
      } else {
        writeWrapped(e, `     ${line.text}`);
      }
    }
    for (const row of getCustomExtraPrintRows(item)) {
      if (row.right) {
        e.line(formatTwoColumnLine(`     ${row.left}`, row.right));
      } else {
        writeWrapped(e, `     ${row.left}`);
      }
    }
    if (item.notes || item.specialInstructions) {
      writeWrapped(
        e,
        `     Note: ${toPrinterText(item.notes || item.specialInstructions)}`,
      );
    }
  };

  entry.mainItems.forEach((it, idx) => {
    if (idx > 0) e.line("  ---");
    const linked = it.groupSectionId
      ? extrasBySection.get(it.groupSectionId) || []
      : [];
    const sectionTotal =
      itemLineTotalForPrint(it) +
      linked.reduce((sum, ex) => sum + itemLineTotalForPrint(ex), 0);
    writeSubReceipt(it, false, sectionTotal);
    for (const ex of linked) writeSubReceipt(ex, true);
  });
  for (const it of unlinkedExtras) writeSubReceipt(it, true);
}

/**
 * Build ESC/POS for a test ticket.
 */
export function buildTestTicket({
  name,
  target,
  host,
  port,
  connectionType,
  systemPrinterName,
  paperWidthMm,
  protocol,
}) {
  return withPrinterProtocol({ protocol, name, systemPrinterName }, () =>
    withPaperWidthMm(paperWidthMm, () => {
      const e = encoder();
      e.init();
      e.align(1).bold(true).line("TASTY BITES").bold(false);
      e.line("PRINTER TEST");
      e.resetStyle();
      e.line(divider());
      e.line(`Printer: ${name || "Test"}`);
      e.line(`Target:  ${target || "-"}`);
      e.line(`Conn:    ${connectionType || "-"}`);
      if (systemPrinterName) {
        e.line(`System:  ${systemPrinterName}`);
      } else if (host) {
        e.line(`Address: ${host}:${port || 9100}`);
      }
      e.line(
        `Width:   ${activeWidth} cols / ${Number(paperWidthMm) || 80}mm`,
      );
      e.line(divider());
      e.align(1).line(toPrinterText(formatReceiptDateTimeInRestaurantTz(new Date())));
      e.resetStyle();
      e.line("");
      e.cut();
      return e.toBase64();
    }),
  );
}

/**
 * Kitchen Order Ticket — matches KitchenOrderTicket.jsx
 */
export function buildKotTicket({
  job,
  order,
  kotItems = [],
  restaurantName,
  serverName,
  guestCount,
  isReprint = false,
  paperWidthMm,
}) {
  return withPaperWidthMm(paperWidthMm, () =>
    buildKotTicketInner({
      job,
      order,
      kotItems,
      restaurantName,
      serverName,
      guestCount,
      isReprint,
    }),
  );
}

function buildKotTicketInner({
  job,
  order,
  kotItems = [],
  restaurantName,
  serverName,
  guestCount,
  isReprint = false,
}) {
  if (
    String(job?.printType || "").toUpperCase() === "GIFT_CARD_RECEIPT" ||
    job?.metadata?.giftcardId
  ) {
    return buildGiftCardReceiptTicket({
      job,
      restaurantName,
      serverName,
      isReprint,
    });
  }

  const e = encoder();
  e.init();

  const brand =
    restaurantName || job?.metadata?.restaurantName || "TASTY BITES";
  const orderNumber =
    job?.metadata?.orderNumber || order?.orderNumber || "-";
  const tableNo = resolveTableNo(job, order);
  const floorName = resolveFloorName(job, order);
  const tableLabel = formatKotTableOnly(tableNo, floorName);
  const orderTypeLabel = getOrderTypeLabel(order);
  const directSale = isDirectSaleOrder(order);
  const rawPartyLabel =
    job?.metadata?.partyName ||
    order?.partyName ||
    order?.guestName ||
    job?.metadata?.guestName ||
    (directSale ? orderTypeLabel : "");
  const partyLabel = formatKotPartyOnly(rawPartyLabel, floorName);
  const note = job?.metadata?.specialNote || order?.specialNote;
  const items = kotItems.length
    ? kotItems
    : job?.metadata?.kotItems || order?.items || [];
  const reprint =
    isReprint ||
    Boolean(job?.parentPrintJobId || job?.metadata?.isReprint) ||
    (Number(job?.attemptCount) || 0) > 1;

  e.align(1).size(1, 2).bold(true).line(toPrinterText(String(brand).toUpperCase()));
  const isWaiveKot =
    Boolean(job?.metadata?.isWaiveKot) ||
    String(order?.status || "").toUpperCase() === "WAIVED";
  const isOnlineOrderAlert = Boolean(job?.metadata?.isOnlineOrderAlert);
  const waiveOrderNo = order?.orderNumber || job?.metadata?.orderNumber || "";
  const onlineOrderNo = order?.orderNumber || job?.metadata?.orderNumber || "";
  const onlinePhone =
    job?.metadata?.contactNumber || order?.contactNumber || "";
  const onlinePickup = job?.metadata?.pickupLabel || "";
  e.size(2, 2).line(
    isWaiveKot
      ? "WAIVED KOT"
      : isOnlineOrderAlert
        ? "ONLINE ORDER"
        : "KOT",
  );
  if (isWaiveKot) {
    if (waiveOrderNo) {
      e.size(1, 2).line(`ORDER #${toPrinterText(String(waiveOrderNo))}`);
    }
    e.size(2, 2).line("*** WAIVED OFF ***");
  }
  if (isOnlineOrderAlert) {
    if (onlineOrderNo) {
      e.size(1, 2).line(`ORDER #${toPrinterText(String(onlineOrderNo))}`);
    }
  }
  if (reprint) {
    e.size(1, 2).line("*** REPRINT ***");
  }
  if (!isOnlineOrderAlert) {
    e.size(2, 2).line(
      toPrinterText(
        directSale
          ? partyLabel || orderTypeLabel
          : tableLabel || orderTypeLabel,
      ),
    );
    e.size(1, 2).line(toPrinterText(String(orderTypeLabel).toUpperCase()));
  }
  e.resetStyle();
  e.line(divider("="));

  e.size(1, 2);
  e.line(`Sent: ${formatSentAt(order?.createdAt || job?.createdAt)}`);
  if (serverName) e.line(`Server: ${toPrinterText(serverName)}`);
  if (partyLabel) e.line(`Party: ${toPrinterText(partyLabel)}`);
  if (isOnlineOrderAlert && onlinePhone) {
    e.line(`Phone: ${toPrinterText(String(onlinePhone))}`);
  }
  if (isOnlineOrderAlert && onlinePickup) {
    e.line(`Pickup: ${toPrinterText(String(onlinePickup))}`);
  }
  const resolvedGuests =
    guestCount != null && guestCount !== ""
      ? guestCount
      : order?.guestCount != null && order?.guestCount !== ""
        ? order?.guestCount
        : null;
  if (resolvedGuests != null) {
    e.line(`Guests: ${resolvedGuests}`);
  }
  e.size(1, 1);
  e.line(divider("-"));

  const normalizeSeat = (item) => {
    if (
      item?.seatNumber === undefined ||
      item?.seatNumber === null ||
      item?.seatNumber === ""
    ) {
      if (item?.seat != null && item.seat !== "" && !/^table$/i.test(String(item.seat))) {
        const n = Number(item.seat);
        return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
      }
      return null;
    }
    const n = Number(item.seatNumber);
    return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
  };

  const seatGroups = [];
  const seatMap = new Map();
  for (const item of items) {
    const seat = normalizeSeat(item);
    const key = seat == null ? "table" : String(seat);
    if (!seatMap.has(key)) {
      const group = {
        seat,
        label: seat == null ? "TABLE" : `SEAT ${seat}`,
        items: [],
      };
      seatMap.set(key, group);
      seatGroups.push(group);
    }
    seatMap.get(key).items.push(item);
  }
  seatGroups.sort((a, b) => {
    if (a.seat == null) return 1;
    if (b.seat == null) return -1;
    return a.seat - b.seat;
  });

  const showSeatHeaders = items.some((it) => normalizeSeat(it) != null);

  if (!seatGroups.length) {
    e.line("(no items)");
  } else {
    let seatPrinted = 0;
    for (const seatGroup of seatGroups) {
      if (showSeatHeaders) {
        writeSeatBanner(e, seatGroup.label, {
          blankBefore: seatPrinted > 0,
          dividerBefore: seatPrinted > 0,
        });
        seatPrinted += 1;
      }
      for (const entry of groupOrderItemsForPrint(seatGroup.items, {
        includeSeatInKey: false,
      })) {
        if (entry.type === "group") {
          writeGroupedTicketItem(e, entry, {
            qtySep: "x",
            includeSeats: false,
            itemWidthScale: 1,
            itemHeightScale: 2,
            itemFontB: false,
            includeSubOptions: true,
          });
        } else {
          writeTicketItem(e, entry.item, {
            qtySep: "x",
            includeSeats: false,
            itemWidthScale: 1,
            itemHeightScale: 2,
            itemFontB: false,
            includeSubOptions: true,
          });
        }
        e.line("");
      }
      e.size(1, 1);
    }
    e.line("");
    e.line("");
  }

  if (note) {
    e.line(divider("-"));
    e.size(1, 2).bold(true);
    writeWrapped(e, `NOTES: ${note}`);
    e.bold(false).size(1, 1);
  }

  e.line(divider("="));
  const isOnlineSource =
    isOnlineOrderAlert ||
    String(order?.source || "").toUpperCase() === "ONLINE";
  const isBarKot =
    String(job?.printType || "").toUpperCase() === "BAR_RECEIPT" ||
    String(order?.orderType || "").toUpperCase() === "BAR";
  const kotFooterLabel = isBarKot
    ? "Bar"
    : tableLabel
      ? tableLabel
      : isOnlineSource
        ? "Online"
        : String(orderTypeLabel || "").toUpperCase().includes("TAKE")
          ? "Takeaway"
          : orderTypeLabel || "KOT";
  e.align(1)
    .size(1, 2)
    .line(`*** ${toPrinterText(String(kotFooterLabel))} ***`);
  e.resetStyle();
  e.line("");
  e.line("");
  e.line("");
  e.line("");
  e.line("");
  e.cut();
  return e.toBase64();
}

/**
 * Bar / Counter ticket — matches BarReceipt.jsx
 */
export function buildBarTicket({
  job,
  order,
  kotItems = [],
  restaurantName,
  serverName,
  guestCount,
  isReprint = false,
  paperWidthMm,
}) {
  return withPaperWidthMm(paperWidthMm, () =>
    buildBarTicketInner({
      job,
      order,
      kotItems,
      restaurantName,
      serverName,
      guestCount,
      isReprint,
    }),
  );
}

function buildBarTicketInner({
  job,
  order,
  kotItems = [],
  restaurantName,
  serverName,
  guestCount,
  isReprint = false,
}) {

  const e = encoder();
  e.init();

  const brand =
    restaurantName || job?.metadata?.restaurantName || "TASTY BITES";
  const orderNumber =
    job?.metadata?.orderNumber || order?.orderNumber || "-";
  const tableNo = resolveTableNo(job, order);
  const floorName = resolveFloorName(job, order);
  const tableLabel = formatKotTableOnly(tableNo, floorName).replace(
    /^Table\s+/i,
    "",
  );
  const orderTypeLabel = getOrderTypeLabel(order);
  const directSale = isDirectSaleOrder(order);
  const partyLabel = String(
    job?.metadata?.partyName ||
      order?.partyName ||
      order?.guestName ||
      job?.metadata?.guestName ||
      "",
  ).trim();
  const covers =
    guestCount != null && guestCount !== ""
      ? Number(guestCount)
      : order?.guestCount != null && order?.guestCount !== ""
        ? Number(order.guestCount)
        : null;
  const note = job?.metadata?.specialNote || order?.specialNote;
  const items = kotItems.length
    ? kotItems
    : job?.metadata?.barItems || job?.metadata?.kotItems || order?.items || [];
  const reprint =
    isReprint ||
    Boolean(job?.parentPrintJobId || job?.metadata?.isReprint) ||
    (Number(job?.attemptCount) || 0) > 1;

  e.align(1).bold(true).line(toPrinterText(String(brand).toUpperCase()));
  e.bold(false);
  e.align(1).bold(true).line("BAR RECEIPT").bold(false);
  if (reprint) {
    e.align(1).bold(true).line("*** REPRINT ***").bold(false);
  }
  e.align(1)
    .bold(true)
    .line(toPrinterText(String(orderTypeLabel).toUpperCase()))
    .bold(false);
  e.resetStyle();

  if (partyLabel) {
    const partyLine =
      covers != null
        ? `Party: ${partyLabel} (${covers})`
        : `Party: ${partyLabel}`;
    e.bold(true).line(toPrinterText(partyLine.toUpperCase())).bold(false);
  }
  if (!directSale) {
    e.bold(true)
      .line(
        toPrinterText(`Table: ${tableLabel || orderTypeLabel}`.toUpperCase()),
      )
      .bold(false);
  }

  e.line(divider("-"));

  e.line(`Sent: ${formatSentAt(order?.createdAt || job?.createdAt)}`);
  if (!directSale && tableLabel) {
    const coverBit =
      covers != null
        ? `, ${covers} Cover${covers === 1 ? "" : "s"}`
        : "";
    e.line(toPrinterText(`Table: ${tableLabel}${coverBit}`));
  }
  e.line(`Order type: ${orderTypeLabel}`);
  if (partyLabel) e.line(`Party Name: ${toPrinterText(partyLabel)}`);
  if (serverName) e.line(`Server: ${toPrinterText(serverName)}`);

  if (note) {
    e.line("");
    e.bold(true).line("NOTES").bold(false);
    writeWrapped(e, note);
  }

  e.line(divider("="));
  e.bold(true).line("DRINKS").bold(false);
  e.line("");

  if (!items.length) {
    e.line("(no items)");
  } else {
    for (const entry of groupOrderItemsForPrint(items)) {
      if (entry.type === "group") {
        writeGroupedTicketItem(e, entry, { qtySep: "x", includeSeats: true });
      } else {
        writeTicketItem(e, entry.item, { qtySep: "x", includeSeats: true });
      }
      e.line("");
    }
  }

  e.line(divider("="));
  e.align(1).line("*** BAR ***");
  e.resetStyle();
  e.line("");
  e.line("");
  e.line("");
  e.line("");
  e.line("");
  e.cut();
  return e.toBase64();
}

/**
 * Customer receipt — matches CustomerReceipt.jsx
 */
export function buildReceiptTicket({
  job,
  order,
  restaurantName,
  restaurantDetails = null,
  serverName,
  guestCount,
  isReprint = false,
  paperWidthMm,
}) {
  return withPaperWidthMm(paperWidthMm, () =>
    buildReceiptTicketInner({
      job,
      order,
      restaurantName,
      restaurantDetails,
      serverName,
      guestCount,
      isReprint,
    }),
  );
}

function buildReceiptTicketInner({
  job,
  order,
  restaurantName,
  restaurantDetails = null,
  serverName,
  guestCount,
  isReprint = false,
}) {

  const e = encoder();
  const rest = restaurantDetails || {};
  const brand =
    rest.name ||
    restaurantName ||
    job?.metadata?.restaurantName ||
    "TASTY BITES";
  const restAddress =
    rest.address ||
    "345 Main Street South\nExeter, ON, Canada, N0M 1S6";
  const restPhone = rest.phone || "519 235 0050";
  const hstNumber = rest.hstNumber || "740811146";
  const thankYou =
    rest.thankYouMessage || "Thank You! Please Come Again!";

  const reprint =
    isReprint ||
    Boolean(job?.parentPrintJobId || job?.metadata?.isReprint) ||
    (Number(job?.attemptCount) || 0) > 1;

  const orderNumber =
    job?.metadata?.orderNumber || order?.orderNumber || "-";
  const invoiceNumber = order?.invoiceNumber || "-";
  const tableNo = resolveTableNo(job, order);
  const floorName = resolveFloorName(job, order);
  const tableLabel = formatKotTableOnly(tableNo, floorName).replace(
    /^Table\s+/i,
    "",
  );
  const meta = job?.metadata || {};
  const hidePayment =
    Boolean(meta.hidePaymentSection) || Boolean(meta.isPrePaymentBill);
  const isSplitReceipt = Boolean(meta.isSplitReceipt);
  const seatFilter = resolveSplitReceiptSeatFilter(meta, order);
  const itemFilter = resolveSplitReceiptItemFilter(meta, order);
  const partyLabel = isSplitReceipt
    ? String(meta.splitName || meta.partyName || meta.guestName || "").trim() ||
      order?.partyName ||
      order?.guestName ||
      ""
    : order?.partyName ||
      order?.guestName ||
      job?.metadata?.partyName ||
      job?.metadata?.guestName ||
      "";

  const taxBreakdown = Array.isArray(order?.taxBreakdown)
    ? order.taxBreakdown
    : [];
  const hstAmount =
    taxBreakdown.length > 0
      ? taxBreakdown.reduce((sum, t) => sum + Number(t.amount || 0), 0)
      : Number(order?.taxTotal || 0);

  const rawOrder = order || {};

  const methodStr = String(
    rawOrder.paymentMethod ||
    meta.paymentMethod ||
    rawOrder.method ||
    meta.method ||
    "",
  ).trim();

  const tip = Number(
    isSplitReceipt ? meta.tipAmount ?? 0 : rawOrder.tipAmount ?? meta.tipAmount ?? 0,
  );
  let discount = Number(rawOrder.discountTotal ?? meta.discountTotal ?? 0);
  let serviceCharge = Number(
    rawOrder.serviceChargeTotal ?? meta.serviceChargeTotal ?? 0,
  );
  const giftUsed = Number(
    rawOrder.giftcardUsedAmount ??
    rawOrder.giftCardUsedAmount ??
    rawOrder.giftCardUsed ??
    meta.giftcardUsedAmount ??
    meta.giftCardUsedAmount ??
    meta.giftCardUsed ??
    0,
  );
  const cash = Number(
    isSplitReceipt
      ? meta.cashAmount ?? rawOrder.cashAmount ?? 0
      : rawOrder.cashAmount ?? meta.cashAmount ?? 0,
  );
  const card = Number(
    isSplitReceipt
      ? meta.cardAmount ?? rawOrder.cardAmount ?? 0
      : rawOrder.cardAmount ?? meta.cardAmount ?? 0,
  );
  let orderTotal = Number(
    rawOrder.totalAmount ?? meta.totalAmount ?? rawOrder.amount ?? 0,
  );
  let grandTotal = orderTotal + tip;

  const cardLabelMatch = methodStr.match(/Card\s*-\s*([^+/]+)/i);
  const cardLabel = cardLabelMatch
    ? `Card (${cardLabelMatch[1].trim()})`
    : "Card";

  const tipMethod = String(rawOrder.tipMethod || meta.tipMethod || "").trim();
  let tipLabel = "Tip";
  if (tip > 0) {
    if (/gift/i.test(tipMethod)) tipLabel = "Tip (Gift Card)";
    else if (/cash/i.test(tipMethod)) tipLabel = "Tip (Cash)";
    else if (/card/i.test(tipMethod)) tipLabel = "Tip (Card)";
    else if (/gift\s*card/i.test(methodStr) && !/cash|card\s*-/i.test(methodStr)) {
      tipLabel = "Tip (Gift Card)";
    } else if (/cash/i.test(methodStr) && !/card/i.test(methodStr)) {
      tipLabel = "Tip (Cash)";
    } else if (/card/i.test(methodStr) && !/cash/i.test(methodStr)) {
      tipLabel = "Tip (Card)";
    } else if (/cash/i.test(methodStr)) tipLabel = "Tip (Cash)";
    else if (/card/i.test(methodStr)) tipLabel = "Tip (Card)";
  }

  const hasPaymentSplit =
    giftUsed > 0 || cash > 0 || card > 0 || Boolean(methodStr);

  const allItems = order?.items || [];
  const items = itemFilter.filter
    ? filterItemsBySplitRefs(allItems, itemFilter.itemRefs)
    : seatFilter.filter
      ? Array.isArray(seatFilter.seatNumbers) && seatFilter.seatNumbers.length > 1
        ? filterItemsBySeats(allItems, seatFilter.seatNumbers)
        : filterItemsBySeat(allItems, seatFilter.seatNumber)
      : allItems;
  const seatScopedTotals =
    (itemFilter.filter || seatFilter.filter) && isSplitReceipt
      ? proportionalOrderTotalsForItems(order, items)
      : null;
  if (seatScopedTotals) {
    discount = Number(seatScopedTotals.discountTotal || 0);
    serviceCharge = Number(seatScopedTotals.serviceChargeTotal || 0);
    orderTotal = isSplitReceipt
      ? Number(meta.splitAmount ?? seatScopedTotals.totalAmount ?? 0)
      : Number(seatScopedTotals.totalAmount || 0);
    grandTotal = orderTotal + tip;
  }
  const receiptSubTotal = seatScopedTotals?.subTotal ?? order?.subTotal;
  const receiptHstAmount = seatScopedTotals
    ? Number(seatScopedTotals.taxTotal || 0)
    : hstAmount;
  const regularItems = items.filter((item) => !isOfferItem(item));
  const offerItems = items.filter((item) => isOfferItem(item));

  const discountPct = (() => {
    if (order?.discountPercent != null && Number(order.discountPercent) > 0) {
      return Number(order.discountPercent);
    }
    const numSub = Number(receiptSubTotal ?? order?.subTotal ?? 0);
    const numDisc = Number(discount || 0);
    if (numSub > 0 && numDisc > 0) {
      return Math.round((numDisc / numSub) * 1000) / 10;
    }
    return null;
  })();

  const discountLabel = (() => {
    if (discountPct != null && discountPct > 0) {
      return `Discount (${discountPct}%)`;
    }
    if (discount > 0) {
      return `Discount ($${discount.toFixed(2)})`;
    }
    return "Discount";
  })();

  const totalHstRate = (() => {
    const breakdownRatesSum = taxBreakdown.reduce(
      (sum, t) => sum + (Number(t.rate) || 0),
      0,
    );
    if (breakdownRatesSum > 0) {
      return Math.round(breakdownRatesSum * 10) / 10;
    }
    const taxableBase = Math.max(
      0,
      Number(receiptSubTotal || 0) - Number(discount || 0),
    );
    if (taxableBase > 0 && receiptHstAmount > 0) {
      return Math.round((receiptHstAmount / taxableBase) * 1000) / 10;
    }
    if (
      Number(receiptSubTotal || 0) > 0 &&
      (receiptHstAmount > 0 || Number(order?.taxTotal || 0) > 0)
    ) {
      return (
        Math.round(
          (Number(receiptHstAmount || order?.taxTotal || 0) /
            Number(receiptSubTotal)) *
            1000,
        ) / 10
      );
    }
    return null;
  })();

  const hstLabel =
    totalHstRate != null && totalHstRate > 0
      ? `HST (${totalHstRate}%)`
      : "HST";

  e.init();

  e.align(1).bold(true).line(toPrinterText(String(brand).toUpperCase())).bold(false);
  if (reprint) {
    e.align(1).bold(true).line("*** REPRINT ***").bold(false);
  }
  e.align(1).line(toPrinterText(restPhone));
  e.align(1).line(formatSentAt(order?.createdAt || order?.updatedAt || job?.createdAt));
  e.resetStyle();
  e.line(divider("-"));

  e.line(`Invoice No: ${invoiceNumber}`);
  const orderTypeLabel = getOrderTypeLabel(order);
  if (!isSplitReceipt) {
    e.line(`Order type: ${orderTypeLabel}`);
  }
  e.line(`Server: ${toPrinterText(serverName || "Server")}`);
  if (shouldShowTable({ ...order, tableNo }) && tableLabel) {
    e.line(`Table: ${toPrinterText(tableLabel)}`);
  }
  if (partyLabel) {
    e.line(`Party: ${toPrinterText(partyLabel)}`);
  }
  const resolvedGuests =
    guestCount != null && guestCount !== ""
      ? guestCount
      : order?.guestCount != null && order?.guestCount !== ""
        ? order?.guestCount
        : null;
  if (resolvedGuests != null) {
    e.line(`Guests: ${resolvedGuests}`);
  }
  e.line(`HST: ${toPrinterText(hstNumber)}`);

  e.line(divider("-"));
  e.bold(true).line(formatTwoColumnLine("ITEM", "AMOUNT")).bold(false);

  const normalizeReceiptSeat = (item) => {
    if (item?.seatNumber != null && item.seatNumber !== "") {
      const n = Number(item.seatNumber);
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    }
    if (
      item?.seat != null &&
      item.seat !== "" &&
      !/^table$/i.test(String(item.seat))
    ) {
      const n = Number(item.seat);
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    }
    return null;
  };
  const showReceiptSeatHeaders =
    !seatFilter.filter &&
    !itemFilter.filter &&
    items.some((it) => normalizeReceiptSeat(it) != null);
  if (showReceiptSeatHeaders) {
    const seatMap = new Map();
    for (const item of items) {
      const seat = normalizeReceiptSeat(item);
      const key = seat == null ? "table" : String(seat);
      if (!seatMap.has(key)) {
        seatMap.set(key, {
          seat,
          label: seat == null ? "TABLE" : `SEAT ${seat}`,
          items: [],
        });
      }
      seatMap.get(key).items.push(item);
    }
    const ordered = [
      ...[...seatMap.values()]
        .filter((g) => g.seat != null)
        .sort((a, b) => a.seat - b.seat),
      ...(seatMap.has("table") ? [seatMap.get("table")] : []),
    ];
    ordered.forEach((group, idx) => {
      writeSeatBanner(e, group.label, { dividerBefore: idx > 0 });
      const regs = group.items.filter((it) => !isOfferItem(it));
      const offers = group.items.filter((it) => isOfferItem(it));
      for (const entry of groupOrderItemsForPrint(regs, {
        includeSeatInKey: false,
      })) {
        if (entry.type === "group") writeGroupedReceiptItem(e, entry);
        else writeReceiptItem(e, entry.item);
      }
      if (offers.length) {
        if (regs.length) e.line(divider("-"));
        e.bold(true).line("OFFERS").bold(false);
        e.line(divider("-"));
        for (const item of offers) writeReceiptItem(e, item);
      }
      e.line("");
    });
  } else {
    for (const entry of groupOrderItemsForPrint(regularItems, {
      includeSeatInKey: false,
    })) {
      if (entry.type === "group") writeGroupedReceiptItem(e, entry);
      else writeReceiptItem(e, entry.item);
    }
    if (offerItems.length) {
      if (regularItems.length) e.line(divider("-"));
      e.bold(true).line("OFFERS").bold(false);
      e.line(divider("-"));
      for (const item of offerItems) writeReceiptItem(e, item);
    }
  }
  if (!items.length) e.line("(no items)");

  e.line(divider("-"));
  e.line(formatTwoColumnLine("Subtotal", money(receiptSubTotal)));
  if (discount > 0) {
    e.line(
      formatTwoColumnLine(discountLabel, `-${money(discount).slice(1)}`),
    );
    e.line(
      formatTwoColumnLine(
        "Net Amount",
        money(Math.max(0, Number(receiptSubTotal || 0) - discount)),
      ),
    );
  }
  if (receiptHstAmount > 0 || (discount > 0 && totalHstRate > 0)) {
    e.line(formatTwoColumnLine(hstLabel, money(receiptHstAmount)));
  }
  if (serviceCharge > 0) {
    e.line(
      formatTwoColumnLine(
        order?.serviceChargeName || "Server Charge",
        money(serviceCharge),
      ),
    );
  }
  if (tip > 0) {
    e.line(formatTwoColumnLine("Order Total", money(orderTotal)));
    e.line(formatTwoColumnLine(tipLabel, money(tip)));
  }

  e.line(divider("-"));
  e.bold(true)
    .line(formatTwoColumnLine("TOTAL", money(grandTotal)))
    .bold(false);

  if (!hidePayment && isSplitReceipt) {
    e.line(divider("-"));
    const slipAmount = Number(meta.splitAmount ?? 0);
    const slipMethod = String(meta.splitMethod || methodStr || "");
    const slipCardMatch = slipMethod.match(/Card\s*-\s*([^+/]+)/i);
    const slipCardLabel = slipCardMatch
      ? `Card (${slipCardMatch[1].trim()})`
      : cardLabel;
    // Prefer explicit tender amounts (they include tip, matching CustomerReceipt.jsx).
    if (cash > 0 && card > 0) {
      e.bold(true)
        .line(formatTwoColumnLine("Cash", money(cash)))
        .line(formatTwoColumnLine(slipCardLabel, money(card)))
        .bold(false);
    } else if (cash > 0) {
      e.bold(true).line(formatTwoColumnLine("Cash", money(cash))).bold(false);
    } else if (card > 0) {
      e.bold(true)
        .line(formatTwoColumnLine(slipCardLabel, money(card)))
        .bold(false);
    } else {
      const fallbackAmt = grandTotal > 0 ? grandTotal : slipAmount;
      const fallbackLabel =
        /cash/i.test(slipMethod) && !/card/i.test(slipMethod)
          ? "Cash"
          : slipCardMatch
            ? slipCardLabel
            : /card/i.test(slipMethod)
              ? "Card"
              : /cash/i.test(slipMethod)
                ? "Cash"
                : toPrinterText(slipMethod || "Paid");
      e.bold(true)
        .line(formatTwoColumnLine(fallbackLabel, money(fallbackAmt)))
        .bold(false);
    }
  } else if (!hidePayment && hasPaymentSplit) {
    e.line(divider("-"));
    e.bold(true).line("PAYMENT METHOD").bold(false);
    if (giftUsed > 0) {
      e.line(formatTwoColumnLine("Gift Card", money(giftUsed)));
    }
    if (cash > 0) e.line(formatTwoColumnLine("Cash", money(cash)));
    const cardSplitsForPrint = (
      Array.isArray(rawOrder.paymentSplits) ? rawOrder.paymentSplits : []
    ).filter((s) => Number(s?.cardAmount) > 0);
    if (cardSplitsForPrint.length >= 2) {
      for (const s of cardSplitsForPrint) {
        const typeLabel =
          String(s.cardType || "").trim() ||
          String(s.method || "").match(/Card\s*-\s*([^+/]+)/i)?.[1]?.trim() ||
          "";
        const label = typeLabel ? `Card (${typeLabel})` : "Card";
        e.line(formatTwoColumnLine(label, money(Number(s.cardAmount) || 0)));
      }
    } else if (card > 0) {
      e.line(formatTwoColumnLine(cardLabel, money(card)));
    }
    if (giftUsed <= 0 && cash <= 0 && card <= 0 && methodStr) {
      const displayAmount = grandTotal > 0 ? money(grandTotal) : money(orderTotal);
      if (methodStr.includes('+')) {
        e.line(formatTwoColumnLine(toPrinterText(methodStr), displayAmount));
      } else if (/gift/i.test(methodStr)) {
        e.line(formatTwoColumnLine("Gift Card", displayAmount));
      } else if (/cash/i.test(methodStr)) {
        e.line(formatTwoColumnLine("Cash", displayAmount));
      } else if (/card/i.test(methodStr)) {
        e.line(formatTwoColumnLine(cardLabel, displayAmount));
      } else {
        e.line(formatTwoColumnLine(toPrinterText(methodStr), displayAmount));
      }
    }
  }

  e.line(divider("-"));
  e.align(1).bold(true).line(toPrinterText(thankYou)).bold(false);
  e.resetStyle();
  e.line("");
  e.line("");
  e.line("");
  e.line("");
  e.line("");
  e.cut();
  return e.toBase64();
}

/**
 * Route to KOT / bar / receipt builders based on job.printType.
 */
export function buildTicketFromJob({
  job,
  order,
  kotItems = [],
  restaurantName,
  restaurantDetails = null,
  serverName,
  guestCount,
  isReprint,
  paperWidthMm,
  protocol,
  printerName,
  systemPrinterName,
}) {
  return withPrinterProtocol(
    {
      protocol: protocol ?? job?.metadata?.protocol,
      name: printerName ?? job?.metadata?.printerName,
      systemPrinterName:
        systemPrinterName ?? job?.metadata?.systemPrinterName,
    },
    () => {
      const reprintFlag =
        isReprint !== undefined
          ? isReprint
          : Boolean(job?.parentPrintJobId || job?.metadata?.isReprint) ||
            (Number(job?.attemptCount) || 0) > 1;

      const printType = String(job?.printType || "KOT").trim().toUpperCase();
      if (printType === "GIFT_CARD_RECEIPT" || job?.metadata?.giftcardId) {
        return buildGiftCardReceiptTicket({
          job,
          restaurantName,
          restaurantDetails,
          serverName,
          isReprint: reprintFlag,
          paperWidthMm,
        });
      }
      if (printType === "STAFF_PERFORMANCE") {
        return buildStaffPerformanceTicket(job?.metadata || job, {
          paperWidthMm,
          protocol,
          printerName,
          systemPrinterName,
        });
      }
      if (printType === "RECEIPT") {
        return buildReceiptTicket({
          job,
          order,
          restaurantName,
          restaurantDetails,
          serverName,
          guestCount,
          isReprint: reprintFlag,
          paperWidthMm,
        });
      }
      if (printType === "BAR_RECEIPT") {
        return buildBarTicket({
          job,
          order,
          kotItems,
          restaurantName,
          serverName,
          guestCount,
          isReprint: reprintFlag,
          paperWidthMm,
        });
      }
      return buildKotTicket({
        job,
        order,
        kotItems,
        restaurantName,
        serverName,
        guestCount,
        isReprint: reprintFlag,
        paperWidthMm,
      });
    },
  );
}

export function buildGiftCardReceiptTicket({
  job,
  restaurantName,
  restaurantDetails = null,
  serverName,
  isReprint = false,
  paperWidthMm,
} = {}) {
  const meta = job?.metadata && typeof job.metadata === "object" ? job.metadata : {};
  const widthMm = paperWidthMm ?? meta?.paperWidthMm;
  return withPaperWidthMm(widthMm, () => {
    const e = encoder().init();

    const restName =
      restaurantDetails?.name ||
      restaurantName ||
      meta.restaurantName ||
      "TASTY BITES";
    const restPhone =
      restaurantDetails?.phone ||
      meta.restaurantDetails?.phone ||
      meta.restaurantPhone ||
      "";
    const restAddress =
      restaurantDetails?.address ||
      meta.restaurantDetails?.address ||
      meta.restaurantAddress ||
      "";

    const amount = Number(meta.value ?? meta.amount ?? 0);
    const paymentMethod = String(meta.paymentMethod || "").trim();
    const cardType = String(meta.cardType || "").trim();
    const paymentLabel =
      paymentMethod === "Card"
        ? cardType
          ? `Card (${cardType})`
          : "Card"
        : paymentMethod || "-";

    const cardName = String(meta.cardName || "Gift Card").trim();
    const recipientName = String(meta.recipientName || "").trim();
    const recipientPhone = String(meta.recipientPhone || "").trim();
    const recipientEmail = String(meta.recipientEmail || "").trim();
    const status = String(meta.status || "Active").trim();
    const issuedBy = String(serverName || meta.issuedBy || meta.serverName || "").trim();

    const formatShortDate = (val) => {
      if (!val) return "";
      const d = new Date(val);
      if (Number.isNaN(d.getTime())) return String(val);
      return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    };

    const issueDateText = meta.issueDateFormatted || formatShortDate(meta.issueDate);
    const validFromText = formatShortDate(meta.validFrom);
    const validUntilText = formatShortDate(meta.validUntil);
    const printedAtText =
      meta.printedAtFormatted ||
      formatReceiptDateTimeInRestaurantTz(job?.createdAt || new Date());

    // Header
    e.align(1).bold(true).size(1, 2).line(toPrinterText(restName.toUpperCase())).size(1, 1);
    e.bold(false);
    if (restAddress) {
      e.line(toPrinterText(restAddress));
    }
    if (restPhone) {
      e.line(toPrinterText(restPhone));
    }
    e.line("");
    e.bold(true).line("GIFT CARD RECEIPT").bold(false);
    e.line("Issue Confirmation");
    if (isReprint) {
      e.bold(true).line("*** REPRINT ***").bold(false);
    }
    e.line(toPrinterText(printedAtText));

    e.align(0).line(divider("-"));

    // Gift Card Details (NO gift card code printed)
    e.bold(true).line("GIFT CARD DETAILS").bold(false);
    if (cardName) {
      e.line(formatTwoColumnLine("Card", toPrinterText(cardName)));
    }
    if (issueDateText) {
      e.line(formatTwoColumnLine("Issue Date", toPrinterText(issueDateText)));
    }
    if (validFromText) {
      e.line(formatTwoColumnLine("Valid From", toPrinterText(validFromText)));
    }
    if (validUntilText) {
      e.line(formatTwoColumnLine("Valid Until", toPrinterText(validUntilText)));
    }
    if (status) {
      e.line(formatTwoColumnLine("Status", toPrinterText(status)));
    }
    if (issuedBy) {
      e.line(formatTwoColumnLine("Issued By", toPrinterText(issuedBy)));
    }

    // Recipient Details
    if (recipientName || recipientPhone || recipientEmail) {
      e.line(divider("-"));
      e.bold(true).line("RECIPIENT DETAILS").bold(false);
      if (recipientName) {
        e.line(formatTwoColumnLine("Name", toPrinterText(recipientName)));
      }
      if (recipientPhone) {
        e.line(formatTwoColumnLine("Phone", toPrinterText(recipientPhone)));
      }
      if (recipientEmail) {
        e.line(toPrinterText(`Email: ${recipientEmail}`));
      }
    }

    // Payment Summary
    e.line(divider("-"));
    e.bold(true).line("PAYMENT DETAILS").bold(false);
    e.line(formatTwoColumnLine("Mode of Payment", toPrinterText(paymentLabel)));
    e.line(divider("-"));
    e.bold(true).line(formatTwoColumnLine("GIFT CARD AMOUNT", money(amount))).bold(false);

    e.line(divider("-"));
    e.align(1);
    e.line("This receipt confirms that the");
    e.line("above gift card amount has been");
    e.line("issued to the customer.");
    e.line("");
    e.bold(true).line("Thank You! Please Come Again!").bold(false);
    e.resetStyle();
    e.line("");
    e.line("");
    e.line("");
    e.line("");
    e.line("");
    e.cut();
    return e.toBase64();
  });
}

function stripSalesByCategoryLines(rawLines = []) {
  const out = [];
  let skipping = false;
  for (const raw of rawLines) {
    const line = String(raw ?? "");
    const trimmed = line.trim();
    if (/^SALES BY CATEGORY$/i.test(trimmed)) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (/^[-=]{4,}$/.test(trimmed)) {
        skipping = false;
      }
      continue;
    }
    out.push(line);
  }
  return out;
}

export function buildStaffPerformanceTicket(
  payload = {},
  { paperWidthMm, protocol, printerName, systemPrinterName } = {},
) {
  const widthMm = paperWidthMm ?? payload?.paperWidthMm;
  return withPrinterProtocol(
    {
      protocol: protocol ?? payload?.protocol,
      name: printerName ?? payload?.printerName,
      systemPrinterName: systemPrinterName ?? payload?.systemPrinterName,
    },
    () =>
      withPaperWidthMm(widthMm, () => {
        const enc = encoder().init();
        const rawLines = Array.isArray(payload?.lines) && payload.lines.length > 0
          ? payload.lines
          : String(payload?.slipText || "")
              .split(/\r?\n/)
              .filter(Boolean);
        const lines = stripSalesByCategoryLines(rawLines);

        enc.align(1).bold(true).size(1, 2).line("STAFF PERFORMANCE").size(1, 1);
        if (payload?.date) enc.line(toPrinterText(`Date: ${payload.date}`));
        if (payload?.employeeName) enc.line(toPrinterText(String(payload.employeeName)));
        enc.bold(false).align(0).line(divider("-"));

        if (lines.length > 0) {
          for (const rawLine of lines) {
            const line = toPrinterText(rawLine ?? "");
            if (/^={4,}$/.test(line.trim())) {
              enc.line(divider("="));
            } else if (/^-{4,}$/.test(line.trim())) {
              enc.line(divider("-"));
            } else if (line.startsWith("TOTAL DUE")) {
              enc.bold(true).line(line).bold(false);
            } else {
              enc.line(line);
            }
          }
        } else {
          enc.line("No performance summary lines.");
        }

        enc.resetStyle();
        enc.line("");
        enc.line("");
        enc.line("");
        enc.cut();
        return enc.toBase64();
      }),
  );
}

export function base64ToUint8Array(base64) {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export {
  WIDTH,
  formatTwoColumnLine,
  formatKotItemLine,
  formatReceiptItemLine,
  money,
};
