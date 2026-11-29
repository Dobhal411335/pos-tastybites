export const DAYS_OF_WEEK = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const MANAGER_TERMINAL_ROLES = new Set([
  "MANAGER TERMINAL",
  "MASTER TERMINAL",
  "SUPER ADMIN",
  "ADMIN",
]);

export function isDayDiscountManagerRole(role) {
  if (!role) return false;
  return MANAGER_TERMINAL_ROLES.has(String(role).trim().toUpperCase());
}

/**
 * Returns today's weekday name, YYYY-MM-DD, and YYYY-MM in the restaurant's timezone.
 */
export function getTodayDayContext(
  timeZone = process.env.NEXT_PUBLIC_RESTAURANT_TIMEZONE ||
    process.env.RESTAURANT_TIMEZONE ||
    "America/Toronto",
) {
  try {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "long",
    });
    const parts = Object.fromEntries(
      fmt.formatToParts(now).map((p) => [p.type, p.value]),
    );
    const dateISO = `${parts.year}-${parts.month}-${parts.day}`;
    const monthYear = `${parts.year}-${parts.month}`;
    return {
      weekday: parts.weekday || DAYS_OF_WEEK[0],
      dateISO,
      monthYear,
    };
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const jsDay = now.getDay(); // 0=Sun..6=Sat
    const weekday = DAYS_OF_WEEK[(jsDay + 6) % 7];
    return {
      weekday,
      dateISO: `${y}-${m}-${d}`,
      monthYear: `${y}-${m}`,
    };
  }
}

export function isDayDiscountActiveForDate(rule, context) {
  if (!rule || rule.isActive === false) return false;
  if (!context || rule.dayOfWeek !== context.weekday) return false;

  const scheduleType = rule.scheduleType || "weekly";
  if (scheduleType === "weekly") return true;
  if (scheduleType === "monthly") {
    return !rule.monthYear || rule.monthYear === context.monthYear;
  }
  if (scheduleType === "custom") {
    if (rule.customStartDate && rule.customEndDate) {
      return (
        context.dateISO >= rule.customStartDate &&
        context.dateISO <= rule.customEndDate
      );
    }
    return (
      Array.isArray(rule.customDates) &&
      rule.customDates.includes(context.dateISO)
    );
  }
  return false;
}

/**
 * Product-level Day Discount overrides Category-level Day Discount.
 */
export function resolveProductDayDiscount(product, activeRules = []) {
  if (!product || !Array.isArray(activeRules) || activeRules.length === 0) {
    return null;
  }
  const productId = String(product._id || product.id || "");
  const categoryId = String(
    product.category?._id || product.category || "",
  );

  if (productId) {
    const productRule = activeRules.find(
      (r) =>
        r &&
        r.isActive !== false &&
        r.targetType === "product" &&
        String(r.product?._id || r.product || "") === productId,
    );
    if (productRule) return productRule;
  }

  if (categoryId) {
    const categoryRule = activeRules.find(
      (r) =>
        r &&
        r.isActive !== false &&
        r.targetType === "category" &&
        String(r.category?._id || r.category || "") === categoryId,
    );
    if (categoryRule) return categoryRule;
  }

  return null;
}

export function calcDayDiscountAmount(basePrice, rule) {
  const price = Number(basePrice) || 0;
  if (!rule || price <= 0) return 0;
  const val = Number(rule.value) || 0;
  if (val <= 0) return 0;

  if (rule.discountType === "percent") {
    const pct = Math.min(100, Math.max(0, val));
    return Math.min(price, Math.round(((price * pct) / 100) * 100) / 100);
  }
  return Math.min(price, Math.round(val * 100) / 100);
}

export function formatDayDiscountBadge(rule) {
  if (!rule) return "";
  const val = Number(rule.value) || 0;
  if (rule.discountType === "percent") {
    const clean = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, "");
    return `${clean}% Discount`;
  }
  return `$${val.toFixed(2).replace(/\.00$/, "")} Off`;
}

export function formatDayDiscountShort(rule) {
  if (!rule) return "";
  const val = Number(rule.value) || 0;
  if (rule.discountType === "percent") {
    const clean = Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, "");
    return `${clean}%`;
  }
  return `$${val.toFixed(2)}`;
}
