/**
 * Sales / floor role helpers (mirrors Mobile/src/utils/floorRoles.ts).
 */

const PRINTER_MANAGER_ROLES = new Set([
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
]);

/** Roles allowed to collect payment from Create Order (table / takeaway / staff). */
const CREATE_ORDER_PAY_ROLES = new Set([
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
]);

/** Roles allowed to view/edit restaurant color palette & theme settings. */
const COLOR_PALETTE_MANAGER_ROLES = new Set([
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
]);

/** Roles that may add / edit / delete restaurant printers. */
export function canManagePrinters(role) {
  if (!role) return false;
  return PRINTER_MANAGER_ROLES.has(String(role).trim().toUpperCase());
}

/** Roles allowed to create, issue, edit, delete, and view gift cards. */
const GIFT_CARD_MANAGER_ROLES = new Set([
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
]);

/** Roles allowed to open the gift cards section (Staff sees Issue & Details only). */
const GIFT_CARD_ACCESS_ROLES = new Set([
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
  "STAFF",
]);

/**
 * Only Manager / Master Terminal / Manager Terminal (and admin) may access
 * the Color Palette theme page in Sales & Admin.
 */
export function canManageColorPalette(role) {
  if (!role) return false;
  return COLOR_PALETTE_MANAGER_ROLES.has(String(role).trim().toUpperCase());
}

/**
 * Only Manager / Master Terminal / Manager Terminal (and admin) may create
 * and manage gift card batches.
 */
export function canManageGiftCards(role) {
  if (!role) return false;
  return GIFT_CARD_MANAGER_ROLES.has(String(role).trim().toUpperCase());
}

/**
 * Manager / Master Terminal / Manager Terminal / Admin / Staff may access
 * the Gift Cards page (Staff is limited to Issue & Details tabs).
 */
export function canAccessGiftCards(role) {
  if (!role) return false;
  return GIFT_CARD_ACCESS_ROLES.has(String(role).trim().toUpperCase());
}

/**
 * Only Manager / Master Terminal / Manager Terminal (and admin) may enable or
 * disable customer online ordering from Admin or Sales.
 */
export function canManageOnlineOrdering(role) {
  if (!role) return false;
  return COLOR_PALETTE_MANAGER_ROLES.has(String(role).trim().toUpperCase());
}

/**
 * Only Manager / Master Terminal (and admin) may Pay Now from Create Order.
 * Staff must use Today's Orders / main counter.
 */
export function canPayFromCreateOrder(role) {
  if (!role) return false;
  return CREATE_ORDER_PAY_ROLES.has(String(role).trim().toUpperCase());
}
