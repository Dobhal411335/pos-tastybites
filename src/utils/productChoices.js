import { getOfferDetailLines, isOfferItem } from "./offerDetails";

export function cleanChoiceList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((value) => String(value).trim()).filter(Boolean);
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Catalog / selection option name from string or `{ name }`. */
export function getSubChoiceName(entry) {
  if (entry == null) return "";
  if (typeof entry === "string" || typeof entry === "number") {
    return String(entry).trim();
  }
  if (typeof entry === "object") {
    return String(entry.name || entry.label || "").trim();
  }
  return "";
}

export function normalizeSubOptions(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const entry of list) {
    const label = getSubChoiceName(entry).trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/** Catalog subChoice: `{ name, price, subOptions? }` (legacy string → price 0). */
export function normalizeCatalogSubChoice(entry) {
  if (entry == null) return null;
  if (typeof entry === "string" || typeof entry === "number") {
    const name = String(entry).trim();
    if (!name) return null;
    return { name, price: 0 };
  }
  if (typeof entry === "object") {
    const name = String(entry.name || entry.label || "").trim();
    if (!name) return null;
    const price = roundMoney(entry.price);
    const subOptions = normalizeSubOptions(entry.subOptions);
    return {
      name,
      price: price >= 0 ? price : 0,
      ...(subOptions.length > 0 ? { subOptions } : {}),
    };
  }
  return null;
}

/** Selection subChoice: `{ name, price, qty, subOption? }` (legacy string / qty label supported). */
export function normalizeSelectionSubChoice(entry) {
  if (entry == null) return null;
  if (typeof entry === "string" || typeof entry === "number") {
    const parsed = parseChoiceLabelWithQty(entry);
    if (!parsed.name || parsed.qty <= 0) return null;
    return { name: parsed.name, price: 0, qty: parsed.qty };
  }
  if (typeof entry === "object") {
    const rawName = String(entry.name || entry.label || "").trim();
    if (!rawName) return null;
    const parsed = parseChoiceLabelWithQty(rawName);
    const name = parsed.name || rawName;
    const rawQty = Number(entry.qty);
    const qty = Number.isFinite(rawQty)
      ? Math.max(1, Math.floor(rawQty))
      : parsed.qty || 1;
    const price = roundMoney(entry.price);
    const subOption = String(entry.subOption || "").trim();
    return {
      name,
      price: price >= 0 ? price : 0,
      qty,
      ...(subOption ? { subOption } : {}),
    };
  }
  return null;
}

export function normalizeCatalogSubChoices(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const entry of list) {
    const opt = normalizeCatalogSubChoice(entry);
    if (!opt) continue;
    const key = opt.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(opt);
  }
  return out;
}

export function normalizeSelectionSubChoices(list) {
  if (!Array.isArray(list)) return [];
  const byName = new Map();
  for (const entry of list) {
    const opt = normalizeSelectionSubChoice(entry);
    if (!opt) continue;
    const key = `${opt.name.toLowerCase()}::${(opt.subOption || "").toLowerCase()}`;
    const prev = byName.get(key);
    if (prev) {
      byName.set(key, {
        name: prev.name,
        price: prev.price || opt.price,
        qty: prev.qty + opt.qty,
        ...(prev.subOption ? { subOption: prev.subOption } : {}),
      });
    } else {
      byName.set(key, opt);
    }
  }
  return [...byName.values()];
}

/** Display label, e.g. "Ranch ×3". */
export function formatSelectionSubChoiceLabel(entry) {
  const opt = normalizeSelectionSubChoice(entry);
  if (!opt) return "";
  return formatChoiceLabelWithQty(opt.name, opt.qty);
}

/** Parse "Ranch ×3" / "Ranch x3" into { name, qty }. */
export function parseChoiceLabelWithQty(raw) {
  const text = String(raw || "").trim();
  if (!text) return { name: "", qty: 0 };
  const match = text.match(/^(.*?)(?:\s*[×xX*]\s*(\d+))\s*$/);
  if (match && match[1] && match[2]) {
    return {
      name: String(match[1]).trim(),
      qty: Math.max(1, Math.floor(Number(match[2]) || 1)),
    };
  }
  return { name: text, qty: 1 };
}

export function formatChoiceLabelWithQty(name, qty = 1) {
  const label = String(name || "").trim();
  const count = Math.max(0, Math.floor(Number(qty) || 0));
  if (!label || count <= 0) return "";
  return count > 1 ? `${label} ×${count}` : label;
}

export function normalizeChoiceOptions(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((group) => ({
      name: String(group?.name || "").trim(),
      subChoices: normalizeCatalogSubChoices(group?.subChoices),
    }))
    .filter((group) => group.name && group.subChoices.length > 0);
}

export function normalizeChoiceSelections(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((group) => ({
      name: String(group?.name || "").trim(),
      subChoices: normalizeSelectionSubChoices(group?.subChoices),
    }))
    .filter((group) => group.name && group.subChoices.length > 0);
}

/** Product catalog: group name → flat option strings (radio at order time) */
export function normalizeCustomData(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((group) => ({
      name: String(group?.name || "").trim(),
      subChoices: cleanChoiceList(group?.subChoices),
    }))
    .filter((group) => group.name && group.subChoices.length > 0);
}

/** Cart / order selections: same shape; at most one option per group */
export function normalizeCustomDataSelections(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((group) => {
      const subChoices = cleanChoiceList(group?.subChoices).slice(0, 1);
      return {
        name: String(group?.name || "").trim(),
        subChoices,
      };
    })
    .filter((group) => group.name && group.subChoices.length > 0);
}

export function productHasChoiceOptions(product) {
  if (normalizeChoiceOptions(product?.choiceOptions).length > 0) return true;
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  return variants.some((v) => normalizeChoiceOptions(v?.choiceOptions).length > 0);
}

/**
 * Product-level choiceOptions ∪ matching variant choiceOptions (by size).
 * On group-name clash, variant groups win.
 */
export function resolveProductChoiceCatalog(product, size) {
  const productGroups = normalizeChoiceOptions(product?.choiceOptions);
  const sizeKey = String(size || "").trim().toLowerCase();
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const matched = sizeKey
    ? variants.find(
        (v) => String(v?.size || "").trim().toLowerCase() === sizeKey,
      )
    : null;
  const variantGroups = normalizeChoiceOptions(matched?.choiceOptions);
  if (!variantGroups.length) return productGroups;
  if (!productGroups.length) return variantGroups;

  const byName = new Map();
  for (const group of productGroups) {
    byName.set(group.name.toLowerCase(), group);
  }
  for (const group of variantGroups) {
    byName.set(group.name.toLowerCase(), group);
  }
  return [...byName.values()];
}

/** Merge choice selection arrays; later entries win on group-name clash. */
export function mergeChoiceSelections(...lists) {
  const byName = new Map();
  for (const list of lists) {
    for (const group of normalizeChoiceSelections(list)) {
      byName.set(group.name.toLowerCase(), group);
    }
  }
  return [...byName.values()];
}

export function productHasCustomData(product) {
  return normalizeCustomData(product?.customData).length > 0;
}

/* -------------------------------------------------------------------------- */
/* Dressing Options (variant-level, multi-select checkboxes, KOT-only display)*/
/* -------------------------------------------------------------------------- */

function normalizeMaxSelect(raw) {
  const n = Math.floor(Number(raw) || 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function normalizeDressingOptions(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((group) => {
      const name = String(group?.name || "").trim();
      const maxSelect = normalizeMaxSelect(group?.maxSelect);
      const options = (Array.isArray(group?.options) ? group.options : [])
        .map((opt) => {
          const optName = String(opt?.name || "").trim();
          const price = roundMoney(opt?.price);
          const subOptions = normalizeSubOptions(opt?.subOptions);
          if (!optName || subOptions.length === 0) return null;
          return {
            name: optName,
            price: price > 0 ? price : 0,
            subOptions,
          };
        })
        .filter(Boolean);
      if (!name || options.length === 0) return null;
      return { name, maxSelect, options };
    })
    .filter(Boolean);
}

/**
 * Dressing sub-options like "With Butter" are default/implicit in the kitchen:
 * omitted when sending to order/KOT and hidden from KOT output so only the
 * option name (e.g. "White Toast:") prints. Options like "No Butter" remain visible.
 */
export function isHiddenKotDressingSubOption(subOption) {
  return /^with\s+butter$/i.test(String(subOption || "").trim());
}

export function normalizeDressingSelections(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((group) => {
      const name = String(group?.name || "").trim();
      const options = (Array.isArray(group?.options) ? group.options : [])
        .map((opt) => {
          const optName = String(opt?.name || "").trim();
          const price = roundMoney(opt?.price);
          const subOptions = normalizeSubOptions(opt?.subOptions);
          if (!optName) return null;
          return {
            name: optName,
            price: price > 0 ? price : 0,
            subOptions,
          };
        })
        .filter(Boolean);
      if (!name || options.length === 0) return null;
      return { name, options };
    })
    .filter(Boolean);
}

export function productHasDressingOptions(product) {
  if (normalizeDressingOptions(product?.dressingOptions).length > 0) return true;
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  return variants.some((v) => normalizeDressingOptions(v?.dressingOptions).length > 0);
}

export function resolveVariantDressingCatalog(product, size) {
  const sizeKey = String(size || "").trim().toLowerCase();
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  if (!sizeKey || !variants.length) return [];
  const matched = variants.find(
    (v) => String(v?.size || "").trim().toLowerCase() === sizeKey,
  );
  return normalizeDressingOptions(matched?.dressingOptions);
}

/**
 * Product-level dressingOptions ∪ matching variant dressingOptions (by size).
 * On group-name clash, variant groups win.
 */
export function resolveProductDressingCatalog(product, size) {
  const productGroups = normalizeDressingOptions(product?.dressingOptions);
  const variantGroups = resolveVariantDressingCatalog(product, size);
  if (!variantGroups.length) return productGroups;
  if (!productGroups.length) return variantGroups;

  const byName = new Map();
  for (const group of productGroups) {
    byName.set(group.name.toLowerCase(), group);
  }
  for (const group of variantGroups) {
    byName.set(group.name.toLowerCase(), group);
  }
  return [...byName.values()];
}

/** Merge dressing selection arrays; later entries win on group-name clash. */
export function mergeDressingSelections(...lists) {
  const byName = new Map();
  for (const list of lists) {
    for (const group of normalizeDressingSelections(list)) {
      byName.set(group.name.toLowerCase(), group);
    }
  }
  return [...byName.values()];
}

/**
 * Filter selected dressing options against catalog allowlist.
 * Attaches authoritative flat sub-section price and enforces maxSelect when > 0.
 */
export function filterDressingSelections(selected, allowed) {
  const allowedGroups = normalizeDressingOptions(allowed);
  if (!allowedGroups.length) return [];

  return normalizeDressingSelections(selected)
    .map((sel) => {
      const groupMatch = allowedGroups.find(
        (g) => g.name.toLowerCase() === sel.name.toLowerCase(),
      );
      if (!groupMatch) return null;

      let remaining = groupMatch.maxSelect > 0 ? groupMatch.maxSelect : Infinity;
      const options = [];

      for (const selOpt of sel.options) {
        if (remaining <= 0) break;
        const optMatch = groupMatch.options.find(
          (o) => o.name.toLowerCase() === selOpt.name.toLowerCase(),
        );
        if (!optMatch) continue;

        const allowByLower = new Map(
          optMatch.subOptions.map((s) => [s.toLowerCase(), s]),
        );
        const picked = [];
        for (const sub of selOpt.subOptions) {
          if (remaining <= 0) break;
          const canonical = allowByLower.get(String(sub || "").trim().toLowerCase());
          if (!canonical) continue;
          if (!picked.includes(canonical)) {
            picked.push(canonical);
            remaining -= 1;
          }
        }
        if (picked.length > 0) {
          options.push({
            name: optMatch.name,
            price: optMatch.price > 0 ? roundMoney(optMatch.price) : 0,
            subOptions: picked,
          });
        } else if (selOpt.subOptions.length === 0) {
          options.push({
            name: optMatch.name,
            price: optMatch.price > 0 ? roundMoney(optMatch.price) : 0,
            subOptions: [],
          });
          remaining -= 1;
        }
      }

      if (!options.length) return null;
      return { name: groupMatch.name, options };
    })
    .filter(Boolean);
}

export function dressingSelectionsUnitTotal(item) {
  return normalizeDressingSelections(item?.dressingSelections).reduce(
    (sum, group) =>
      sum +
      group.options.reduce((optSum, opt) => optSum + roundMoney(opt.price), 0),
    0,
  );
}

export function cartDressingSelectionsKey(selections) {
  return JSON.stringify(
    normalizeDressingSelections(selections)
      .map((group) => ({
        name: group.name,
        options: [...group.options]
          .map((opt) => ({
            name: opt.name,
            price: opt.price,
            subOptions: [...opt.subOptions].sort(),
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
}

export function getDressingDetailLines(item) {
  return normalizeDressingSelections(item?.dressingSelections).flatMap((group) =>
    group.options.map((opt) => ({
      groupName: group.name,
      label: opt.name,
      price: opt.price > 0 ? roundMoney(opt.price) : 0,
      values: opt.subOptions,
      value: opt.subOptions.join(", "),
    })),
  );
}

/**
 * Keep only allowed custom-data selections against product catalog.
 * Caps each group to a single selected option (radio).
 */
export function filterCustomDataSelections(selected, allowed) {
  const allowedGroups = normalizeCustomData(allowed);
  return normalizeCustomDataSelections(selected)
    .map((sel) => {
      const match = allowedGroups.find(
        (group) => group.name.toLowerCase() === sel.name.toLowerCase(),
      );
      if (!match) return null;
      const allowByLower = new Map(
        match.subChoices.map((value) => [value.toLowerCase(), value]),
      );
      const picked = sel.subChoices
        .map((value) => allowByLower.get(String(value || "").trim().toLowerCase()))
        .filter(Boolean);
      if (!picked.length) return null;
      return { name: match.name, subChoices: [picked[0]] };
    })
    .filter(Boolean);
}

/**
 * Keep only allowed choice names. Attaches catalog prices and preserves qty.
 */
export function filterProductChoiceSelections(selected, allowed) {
  const allowedGroups = normalizeChoiceOptions(allowed);
  return normalizeChoiceSelections(selected)
    .map((sel) => {
      const match = allowedGroups.find(
        (group) => group.name.toLowerCase() === sel.name.toLowerCase(),
      );
      if (!match) return null;
      const allowByLower = new Map(
        match.subChoices.map((opt) => [opt.name.toLowerCase(), opt]),
      );

      const byName = new Map();
      for (const value of sel.subChoices) {
        const parsed = normalizeSelectionSubChoice(value);
        if (!parsed?.name) continue;
        const allowedOpt = allowByLower.get(parsed.name.toLowerCase());
        if (!allowedOpt) continue;
        let validSubOption = "";
        if (parsed.subOption && Array.isArray(allowedOpt.subOptions)) {
          const matchedSub = allowedOpt.subOptions.find(
            (s) => String(s).toLowerCase() === parsed.subOption.toLowerCase(),
          );
          if (matchedSub) validSubOption = matchedSub;
        }
        const key = `${allowedOpt.name}::${validSubOption.toLowerCase()}`;
        const prev = byName.get(key);
        const nextQty = (prev?.qty || 0) + parsed.qty;
        byName.set(key, {
          name: allowedOpt.name,
          price: allowedOpt.price,
          qty: nextQty,
          ...(validSubOption ? { subOption: validSubOption } : {}),
        });
      }

      const subChoices = [...byName.values()].filter((opt) => opt.qty > 0);
      if (!subChoices.length) return null;
      return { name: match.name, subChoices };
    })
    .filter(Boolean);
}

function formatDetailSubChoices(subChoices) {
  return normalizeSelectionSubChoices(subChoices)
    .map((opt) => {
      const base = formatChoiceLabelWithQty(opt.name, opt.qty);
      const label = opt.subOption ? `${base} (${opt.subOption})` : base;
      const linePrice = roundMoney(opt.price * opt.qty);
      if (linePrice > 0) {
        return `${label} (+$${linePrice.toFixed(2)})`;
      }
      return label;
    })
    .filter(Boolean)
    .join(", ");
}

export function getProductChoiceDetailLines(item) {
  return normalizeChoiceSelections(item?.choiceSelections).map((group) => ({
    label: group.name,
    value: formatDetailSubChoices(group.subChoices),
  }));
}

export function getCustomDataDetailLines(item) {
  return normalizeCustomDataSelections(item?.customDataSelections).map(
    (group) => ({
      label: group.name,
      value: group.subChoices.join(", "),
    }),
  );
}

export function getAddonChoiceDetailLines(item) {
  return normalizeChoiceSelections(item?.addonChoiceSelections).map((group) => ({
    label: group.name,
    value: formatDetailSubChoices(group.subChoices),
  }));
}

/** Normalize nested addon choice qty map: { [subChoice]: qty }. Accepts legacy string[] / objects. */
export function normalizeAddonChoiceQtyMap(raw) {
  if (!raw) return {};
  if (Array.isArray(raw)) {
    const map = {};
    for (const value of raw) {
      const parsed = normalizeSelectionSubChoice(value);
      if (!parsed?.name || parsed.qty <= 0) continue;
      map[parsed.name] = (Number(map[parsed.name]) || 0) + parsed.qty;
    }
    return map;
  }
  if (typeof raw !== "object") return {};
  const map = {};
  for (const [name, qty] of Object.entries(raw)) {
    const label = String(name || "").trim();
    const count = Math.max(0, Math.floor(Number(qty) || 0));
    if (!label || count <= 0) continue;
    map[label] = count;
  }
  return map;
}

export function sumAddonChoiceQtyMap(raw) {
  return Object.values(normalizeAddonChoiceQtyMap(raw)).reduce(
    (sum, qty) => sum + qty,
    0,
  );
}

/** Cart / KOT facing labels, e.g. ["Ranch ×3", "BBQ ×1"]. */
export function formatAddonChoiceSubChoices(raw) {
  return Object.entries(normalizeAddonChoiceQtyMap(raw))
    .map(([name, qty]) => formatChoiceLabelWithQty(name, qty))
    .filter(Boolean);
}

export function buildAddonChoiceSelectionsFromQtyMaps(
  addon,
  choicesByGroup = {},
) {
  return normalizeChoiceOptions(addon?.choiceOptions)
    .map((group, index) => {
      const qtyMap = normalizeAddonChoiceQtyMap(choicesByGroup[index]);
      const priceByName = new Map(
        group.subChoices.map((opt) => [opt.name.toLowerCase(), opt.price]),
      );
      const subChoices = Object.entries(qtyMap)
        .map(([name, qty]) => {
          const count = Math.max(0, Math.floor(Number(qty) || 0));
          if (!name || count <= 0) return null;
          return {
            name,
            price: priceByName.get(name.toLowerCase()) || 0,
            qty: count,
          };
        })
        .filter(Boolean);
      return { name: group.name, subChoices };
    })
    .filter((group) => group.subChoices.length > 0);
}

/**
 * Validate nested addon choice groups against parent addon qty.
 * Each group total must equal addonQty when the addon has nested options.
 */
export function validateAddonNestedChoiceQtys(addon, addonQty, choicesByGroup = {}) {
  const groups = normalizeChoiceOptions(addon?.choiceOptions);
  if (!groups.length || !(Number(addonQty) > 0)) {
    return { ok: true, errors: [] };
  }
  const errors = [];
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index];
    const total = sumAddonChoiceQtyMap(choicesByGroup[index]);
    const required = Math.max(0, Math.floor(Number(addonQty) || 0));
    if (total !== required) {
      errors.push({
        groupName: group.name,
        total,
        required,
        message:
          total > required
            ? `${group.name}: selected ${total}, but addon qty is only ${required}.`
            : `${group.name}: selected ${total}, must equal addon qty (${required}).`,
      });
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Server-side check for saved/cart addonChoiceSelections vs line qty.
 * Used by public quote/order reprice so kitchen qty labels stay honest.
 */
export function validateAddonChoiceSelectionsAgainstLineQty({
  addon,
  lineQty,
  addonChoiceSelections,
  addonName = "Addon",
} = {}) {
  const groups = normalizeChoiceOptions(addon?.choiceOptions);
  const required = Math.max(0, Math.floor(Number(lineQty) || 0));
  if (!groups.length || required <= 0) {
    return { ok: true, errors: [] };
  }

  const selected = normalizeChoiceSelections(addonChoiceSelections);
  const errors = [];

  for (const group of groups) {
    const sel = selected.find(
      (entry) => entry.name.toLowerCase() === group.name.toLowerCase(),
    );
    const total = sumAddonChoiceQtyMap(sel?.subChoices || []);
    if (total !== required) {
      errors.push({
        groupName: group.name,
        total,
        required,
        message:
          total > required
            ? `${addonName} / ${group.name}: selected ${total}, but qty is only ${required}.`
            : `${addonName} / ${group.name}: selected ${total}, must equal qty (${required}).`,
      });
    }
  }

  return { ok: errors.length === 0, errors };
}

export function isStyleOption(opt, preparationStyle) {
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

export function isStandaloneExtraLine(item) {
  return /^extra$/i.test(String(item?.size || ""));
}

/**
 * Standalone Extra lines store the addon name in both `name` and `options`
 * (options are required for pricing). Skip that label on tickets/cart UI.
 */
export function isRedundantStandaloneExtraOption(item, opt) {
  if (!isStandaloneExtraLine(item)) return false;
  const itemName = String(item?.name || "").trim();
  if (!itemName) return false;
  const label = String(opt || "").trim();
  if (!label) return false;
  if (label.toLowerCase() === itemName.toLowerCase()) return true;
  const escaped = itemName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^(?:addons|extras)\\s*:\\s*${escaped}$`, "i").test(label);
}

/** Addon / extra labels stored on `item.options`, excluding preparation style. */
export function getItemExtraOptions(item) {
  return (item?.options || []).filter((opt) => {
    if (isStyleOption(opt, item?.preparationStyle)) return false;
    if (isRedundantStandaloneExtraOption(item, opt)) return false;
    return true;
  });
}

/**
 * Hide cart modifier text that only repeats a standalone Extra line's name
 * (e.g. "Egg", "Addons: Egg", "Extras: Egg").
 */
export function getVisibleCartModifier(item) {
  const raw = String(item?.modifier || "").trim();
  if (!raw) return "";
  if (!isStandaloneExtraLine(item)) return raw;

  const itemName = String(item?.name || "").trim();
  if (!itemName) return raw;

  const escaped = itemName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exact = new RegExp(`^(?:addons|extras)\\s*:\\s*${escaped}$`, "i");
  if (raw.toLowerCase() === itemName.toLowerCase() || exact.test(raw)) {
    return "";
  }

  // "Addons: Egg · Cooked: Soft" → keep only the nested choice summary
  const prefixed = new RegExp(
    `^(?:addons|extras)\\s*:\\s*${escaped}\\s*[·|]\\s*`,
    "i",
  );
  const stripped = raw.replace(prefixed, "").trim();
  return stripped || raw;
}

/**
 * Kitchen + customer tickets share this so extras, addons, and choices
 * print the same way on both.
 * Nested addon qtys (e.g. "Hot Sauce ×3") are listed per sub-choice for chefs.
 */
export function getReceiptModifierLines(
  item,
  {
    includeSubOptions = false,
    includeGroupNames = true,
    includeDressingOptions = false,
    paidOnly = false,
  } = {},
) {
  const lines = [];
  // Standalone Extra (addon) lines: print the addon name in the title only —
  // never repeat prep style / duplicate addon labels underneath.
  const isExtra = isStandaloneExtraLine(item);
  const style = String(item?.preparationStyle || "").trim();
  const styleLabel = String(item?.preparationStyleLabel || "").trim();
  if (style && !isExtra && !paidOnly) {
    const isGenericLabel =
      !styleLabel || /^style of preparation$/i.test(styleLabel);
    lines.push({
      kind: "style",
      text: isGenericLabel ? `+ ${style}` : `+ ${styleLabel}: ${style}`,
    });
  }

  if (isOfferItem(item)) {
    for (const line of getOfferDetailLines(item)) {
      lines.push({ kind: "offer", text: `${line.label}:` });
      for (const value of line.values || [line.value]) {
        if (value) lines.push({ kind: "offer-item", text: `• ${value}` });
      }
    }
    return lines;
  }

  if (!paidOnly) {
    for (const group of normalizeCustomDataSelections(item?.customDataSelections)) {
      if (includeGroupNames && group.name) {
        lines.push({ kind: "custom-data", text: `${group.name}:` });
      }
      for (const choice of group.subChoices) {
        lines.push({ kind: "custom-data-item", text: `• ${choice}` });
      }
    }
  }

  for (const group of normalizeChoiceSelections(item?.choiceSelections)) {
    const subs = paidOnly
      ? group.subChoices.filter((sub) => roundMoney(sub.price * sub.qty) > 0)
      : group.subChoices;
    if (!subs.length) continue;
    if (includeGroupNames && group.name) {
      lines.push({ kind: "choice", text: `${group.name}:` });
    }
    for (const sub of subs) {
      const baseLabel = formatChoiceLabelWithQty(sub.name, sub.qty);
      const label = sub.subOption
        ? `${baseLabel} (${sub.subOption})`
        : baseLabel;
      const linePrice = roundMoney(sub.price * sub.qty);
      lines.push({
        kind: "choice-item",
        text: `• ${label}`,
        ...(linePrice > 0 ? { price: linePrice, qty: sub.qty } : {}),
      });
    }
  }

  for (const group of normalizeChoiceSelections(item?.addonChoiceSelections)) {
    const subs = paidOnly
      ? group.subChoices.filter((sub) => roundMoney(sub.price * sub.qty) > 0)
      : group.subChoices;
    if (!subs.length) continue;
    if (includeGroupNames && group.name) {
      lines.push({ kind: "addon-choice", text: `${group.name}:` });
    }
    for (const sub of subs) {
      const label = formatChoiceLabelWithQty(sub.name, sub.qty);
      const linePrice = roundMoney(sub.price * sub.qty);
      lines.push({
        kind: "addon-choice-item",
        text: `• ${label}`,
        ...(linePrice > 0 ? { price: linePrice, qty: sub.qty } : {}),
      });
    }
  }

  if (includeDressingOptions) {
    for (const group of normalizeDressingSelections(item?.dressingSelections)) {
      for (const opt of group.options) {
        if (paidOnly && !(Number(opt.price) > 0)) continue;
        const visibleSubs = opt.subOptions.filter(
          (sub) => !isHiddenKotDressingSubOption(sub),
        );
        if (opt.name) {
          const text =
            visibleSubs.length > 0
              ? `${opt.name} (${visibleSubs.join(", ")})`
              : opt.name;
          lines.push({
            kind: "dressing-option",
            text,
            ...(Number(opt.price) > 0 ? { price: Number(opt.price) } : {}),
          });
        }
      }
    }
  }

  for (const opt of getItemExtraOptions(item)) {
    const label = String(opt || "").trim();
    if (label) lines.push({ kind: "extra", text: `+ ${label}` });
  }

  for (const extra of normalizeCustomExtras(item?.customExtras)) {
    const linePrice =
      Math.round(Number(extra.price) * Number(extra.qty) * 100) / 100;
    const qtySuffix = extra.qty > 1 ? ` ×${extra.qty}` : "";
    lines.push({
      kind: "custom-extra",
      text: `+ ${extra.name}${qtySuffix}`,
      price: linePrice,
      qty: extra.qty,
    });
  }
  return lines;
}

export function cartChoiceSelectionsKey(selections) {
  return JSON.stringify(
    normalizeChoiceSelections(selections).map((group) => ({
      name: group.name,
      subChoices: [...group.subChoices]
        .map((opt) => ({
          name: opt.name,
          qty: opt.qty,
          price: opt.price,
          subOption: opt.subOption || "",
        }))
        .sort((a, b) =>
          `${a.name}::${a.subOption}`.localeCompare(`${b.name}::${b.subOption}`),
        ),
    })),
  );
}

export function cartCustomDataSelectionsKey(selections) {
  return JSON.stringify(
    normalizeCustomDataSelections(selections).map((group) => ({
      name: group.name,
      subChoices: [...group.subChoices].sort(),
    })),
  );
}

/** Max qty allowed for a single POS custom extra row. */
export const MAX_CUSTOM_EXTRA_QTY = 99;

/** Normalize free-text POS custom extras: [{ name, price, qty }]. */
export function normalizeCustomExtras(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => {
      const name = String(entry?.name || "").trim();
      const price = Math.round((Number(entry?.price) || 0) * 100) / 100;
      const rawQty = Number(entry?.qty);
      const qty = Number.isFinite(rawQty)
        ? Math.min(
            MAX_CUSTOM_EXTRA_QTY,
            Math.max(1, Math.floor(rawQty)),
          )
        : 1;
      return { name, price, qty };
    })
    .filter(
      (entry) =>
        entry.name &&
        entry.name.length <= 80 &&
        Number.isFinite(entry.price) &&
        entry.price >= 0,
    );
}

/** Unit add-on total for one parent item: sum(price × qty). */
export function customExtrasUnitTotal(list) {
  return normalizeCustomExtras(list).reduce(
    (sum, entry) => sum + entry.price * entry.qty,
    0,
  );
}

export function cartCustomExtrasKey(list) {
  return JSON.stringify(normalizeCustomExtras(list));
}

/** Σ(price × qty) across selection groups. */
export function choiceGroupsUnitTotal(list) {
  return normalizeChoiceSelections(list).reduce((sum, group) => {
    return (
      sum +
      group.subChoices.reduce(
        (groupSum, opt) => groupSum + opt.price * opt.qty,
        0,
      )
    );
  }, 0);
}

/**
 * Product/variant choice unit surcharge (multiplied by item qty).
 * Addon nested choices are absolute (option.qty already distributes line qty).
 */
export function choiceSelectionsUnitTotal(item) {
  return choiceGroupsUnitTotal(item?.choiceSelections);
}

export function addonChoiceSelectionsLineTotal(item) {
  return choiceGroupsUnitTotal(item?.addonChoiceSelections);
}

/** Line total including nested custom extras, priced choices, and dressing options. */
export function getItemLineTotal(item) {
  const qty = Math.max(0, Number(item?.qty ?? item?.quantity) || 0);
  const unit =
    (Number(item?.price) || 0) +
    customExtrasUnitTotal(item?.customExtras) +
    choiceSelectionsUnitTotal(item) +
    dressingSelectionsUnitTotal(item);
  return unit * qty + addonChoiceSelectionsLineTotal(item);
}

/** Base (catalog) line amount before choices / extras. */
export function getItemBaseTotal(item) {
  const qty = Math.max(0, Number(item?.qty ?? item?.quantity) || 0);
  return (Number(item?.price) || 0) * qty;
}

/** Choice + addon-choice + dressing money on a line (absolute). */
export function getItemChoiceTotal(item) {
  const qty = Math.max(0, Number(item?.qty ?? item?.quantity) || 0);
  return (
    (choiceSelectionsUnitTotal(item) + dressingSelectionsUnitTotal(item)) * qty +
    addonChoiceSelectionsLineTotal(item)
  );
}

/** Stored unit tax × qty. */
export function getItemTaxTotal(item) {
  const qty = Math.max(0, Number(item?.qty ?? item?.quantity) || 0);
  return (Number(item?.tax) || 0) * qty;
}

/** Food line + tax for a single item. */
export function getItemGrandTotal(item) {
  return getItemLineTotal(item) + getItemTaxTotal(item);
}

/** Append (+$X.XX) for priced choice / custom-extra receipt lines. */
export function formatReceiptModifierPriceSuffix(line) {
  if (
    (line?.kind === "custom-extra" ||
      line?.kind === "choice-item" ||
      line?.kind === "addon-choice-item") &&
    Number(line?.price) > 0
  ) {
    return ` (+$${Number(line.price).toFixed(2)})`;
  }
  return "";
}

/**
 * Group non-offer order/cart lines that belong to the same product (and seat)
 * into a single visual card/block while keeping all underlying items untouched
 * for pricing, tax, and backend persistence.
 *
 * Each returned entry is either:
 *   { type: "single", key, item, idx }
 *   { type: "group", key, productId, items, mainItems, extraItems, displayName, displayCode, idx }
 */
export function groupOrderItemsForDisplay(
  items = [],
  { includeSeatInKey = true } = {},
) {
  const groups = [];
  const byKey = new Map();

  (Array.isArray(items) ? items : []).forEach((item, idx) => {
    const isOffer =
      Boolean(item?.isOffer) || /^offers?$/i.test(String(item?.category || ""));
    const productId = String(item?.menuItemId || item?.id || "").trim();
    if (isOffer || !productId) {
      groups.push({
        type: "single",
        key: item?.cartId || `${productId || "item"}-${idx}`,
        item,
        idx,
      });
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
      const entry = {
        type: "group",
        key: groupKey,
        productId,
        items: [item],
        idx,
      };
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
      entry.items.forEach((it, subIdx) => {
        out.push({
          type: "single",
          key: it?.cartId || `${entry.productId}-${entry.idx}-${subIdx}`,
          item: it,
          idx: entry.idx + subIdx,
        });
      });
      continue;
    }
    out.push({
      ...entry,
      mainItems,
      extraItems,
      displayName: mainItems[0]?.name || mainItems[0]?.productName || "Item",
      displayCode: mainItems[0]?.productCode || "",
    });
  }
  return out;
}
