"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useSocket } from "@/components/providers/SocketProvider";
import {
  ArrowLeft,
  ArrowUpDown,
  Search,
  Plus,
  Minus,
  Mic,
  NotebookPen,
  CheckCircle2,
  X,
  Tag,
  User,
  Phone,
  Mail,
  MapPin,
  Trash2,
  Loader2,
  LayoutGrid,
  Columns2,
  Columns3,
  Coffee,
  Utensils,
  UtensilsCrossed,
  Wine,
  Cake,
  Pizza,
  Sandwich,
  ShoppingCart,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Check,
  SlidersHorizontal,
  Menu,
  Percent,
  Sparkles,
  Printer,
  Pencil,
  ImageOff,
  Image as ImageIcon,
  Eye,
  EyeOff,
  ArrowRightLeft,
  UserPlus,
  Users,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import CreateOrderSkeleton from "@/components/sales/CreateOrderSkeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import PrintPreviewModal from "@/components/receipts/PrintPreviewModal";
import SplitPrintBillModal from "@/components/sales/SplitPrintBillModal";
import StaffOrderPartyModal from "@/components/sales/StaffOrderPartyModal";
import IngredientChips from "@/components/menu/IngredientChips";
import { useAuth } from "@/components/providers/AuthProvider";
import { useSalesNav } from "@/components/providers/SalesNavContext";
import { buildStaffDiscountState } from "@/lib/orders/staffDiscount";
import { formatTableLocation, resolveDocumentId } from "@/utils/orderDisplay";
import { canPayFromCreateOrder } from "@/utils/floorRoles";
import {
  isSeatSettled,
  isSeatReleased,
  formatSeatLabel,
  getUnsettledSeatNumbers,
  getOrderPaidAmount,
  isSeatBasedPaymentSplits,
  getSessionDisplaySeatNumbers,
} from "@/lib/orders/seatHelpers";
import { countryCodes } from "@/utils/countryCodes";
import { useKeyboardAwareInputs } from "@/hooks/useKeyboardAwareInputs";
import {
  OFFER_CATEGORY,
  isOfferItem,
  cleanOfferList,
  buildOfferOptions,
  offerNeedsOptions,
  buildOfferCartModifier,
} from "@/utils/offerDetails";
import {
  productHasChoiceOptions,
  productHasDressingOptions,
  productHasCustomData,
  normalizeChoiceOptions,
  normalizeChoiceSelections,
  normalizeDressingOptions,
  normalizeDressingSelections,
  isHiddenKotDressingSubOption,
  normalizeCustomData,
  normalizeCustomDataSelections,
  normalizeCustomExtras,
  customExtrasUnitTotal,
  choiceSelectionsUnitTotal,
  dressingSelectionsUnitTotal,
  addonChoiceSelectionsLineTotal,
  cartChoiceSelectionsKey,
  cartDressingSelectionsKey,
  cartCustomDataSelectionsKey,
  cartCustomExtrasKey,
  getItemLineTotal,
  groupOrderItemsForDisplay,
  getVisibleCartModifier,
  isStandaloneExtraLine,
  isRedundantStandaloneExtraOption,
  mergeChoiceSelections,
  mergeDressingSelections,
  formatChoiceLabelWithQty,
  getSubChoiceName,
  normalizeAddonChoiceQtyMap,
  sumAddonChoiceQtyMap,
  buildAddonChoiceSelectionsFromQtyMaps,
  validateAddonNestedChoiceQtys,
} from "@/utils/productChoices";
import { buildModifiedRequestRemark } from "@/utils/modifiedRequestRemark";
import { employeeFetch } from "@/lib/employeeFetch";
import {
  resolveProductDayDiscount,
  calcDayDiscountAmount,
  formatDayDiscountBadge,
  formatDayDiscountShort,
  getTodayDayContext,
} from "@/lib/orders/dayDiscount";

function formatOrderServerName(order, fallbackUser) {
  if (order?.processedByName) return order.processedByName;
  const processed = order?.processedBy;
  if (processed && typeof processed === "object") {
    const name =
      processed.name ||
      [processed.firstName, processed.lastName]
        .filter(Boolean)
        .join(" ")
        .trim();
    if (name) return name;
  }
  if (fallbackUser) {
    const fName = fallbackUser.firstName || "";
    const lName = fallbackUser.lastName || "";
    return fallbackUser.name || `${fName} ${lName}`.trim() || "Server";
  }
  return "Server";
}

/** Resume takeaway/staff only while the order is still open (not paid). */
function isOpenDirectOrderStatus(order) {
  if (!order) return false;
  const status = String(order.status || "").toUpperCase();
  const paid =
    String(order.paymentStatus || "").toUpperCase() === "PAID" ||
    status === "PAID";
  if (paid) return false;
  return status === "PENDING" || status === "CONFIRMED";
}

function persistSalesFloorId(floorId) {
  const id = resolveDocumentId(floorId);
  if (!id) return null;
  try {
    window.localStorage.setItem("sales-active-floor-id", id);
    window.sessionStorage.setItem("sales-active-floor-id", id);
  } catch {
    /* ignore */
  }
  return id;
}

function normalizeCartSeatNumber(value) {
  if (
    value === undefined ||
    value === null ||
    value === "" ||
    value === "table"
  ) {
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.floor(n);
}

/** Header styles for Table + Seat accordions (cycles after Seat 4). */
const SEAT_ACCORDION_STYLES = [
  { header: "bg-primary text-primary-foreground", badge: "bg-white/20 text-primary-foreground" }, // Table
  { header: "bg-[#9CA36A] text-white", badge: "bg-white/20 text-white" }, // Seat 1
  { header: "bg-teal-400 text-white", badge: "bg-white/25 text-white" }, // Seat 2
  { header: "bg-slate-400 text-white", badge: "bg-white/25 text-white" }, // Seat 3
  { header: "bg-violet-500 text-white", badge: "bg-white/20 text-white" }, // Seat 4+
];

function getSeatAccordionStyle(seatNumber) {
  if (seatNumber == null) return SEAT_ACCORDION_STYLES[0];
  const idx = ((Math.floor(seatNumber) - 1) % 4) + 1;
  return SEAT_ACCORDION_STYLES[idx] || SEAT_ACCORDION_STYLES[1];
}

function formatSeatAccordionLabel(seatNumber) {
  if (seatNumber == null) return "Table";
  return `Seat ${String(seatNumber).padStart(2, "0")}`;
}

function getCartFingerprint(items) {
  return (items || [])
    .map(
      (item) =>
        `${item.cartId || item.id}:${item.qty}:${item.name}:${item.size || ""}:s${normalizeCartSeatNumber(item.seatNumber) ?? "t"}`,
    )
    .sort()
    .join("|");
}

function cartOptionsKey(options) {
  return JSON.stringify(
    [...(options || [])]
      .map((opt) => String(opt).trim())
      .filter(Boolean)
      .sort(),
  );
}

function isSameCartLine(a, b) {
  return (
    String(a.id) === String(b.id) &&
    String(a.size || "Standard") === String(b.size || "Standard") &&
    String(a.preparationStyle || "") === String(b.preparationStyle || "") &&
    Number(a.price) === Number(b.price) &&
    Boolean(a.isOffer) === Boolean(b.isOffer) &&
    Boolean(a.isTodaySpecial) === Boolean(b.isTodaySpecial) &&
    normalizeCartSeatNumber(a.seatNumber) ===
    normalizeCartSeatNumber(b.seatNumber) &&
    String(a.notes || "").trim() === String(b.notes || "").trim() &&
    cartOptionsKey(a.options) === cartOptionsKey(b.options) &&
    cartCustomExtrasKey(a.customExtras) ===
    cartCustomExtrasKey(b.customExtras) &&
    cartChoiceSelectionsKey(a.choiceSelections) ===
    cartChoiceSelectionsKey(b.choiceSelections) &&
    cartCustomDataSelectionsKey(a.customDataSelections) ===
    cartCustomDataSelectionsKey(b.customDataSelections) &&
    cartChoiceSelectionsKey(a.addonChoiceSelections) ===
    cartChoiceSelectionsKey(b.addonChoiceSelections) &&
    cartDressingSelectionsKey(a.dressingSelections) ===
    cartDressingSelectionsKey(b.dressingSelections)
  );
}

function getVariantKey(_variant, index) {
  return String(index);
}

function getAddonKey(addon) {
  return String(addon?._id || addon?.name || "");
}

function formatAddonSubChoiceLabel(opt) {
  const name = getSubChoiceName(opt);
  const price = Math.round((Number(opt?.price) || 0) * 100) / 100;
  return price > 0 ? `${name} (+$${price.toFixed(2)})` : name;
}

function formatChoiceChipLabel(opt) {
  const label = formatChoiceLabelWithQty(opt.name, opt.qty);
  const linePrice =
    Math.round((Number(opt.price) || 0) * (Number(opt.qty) || 1) * 100) / 100;
  return linePrice > 0 ? `${label} +$${linePrice.toFixed(2)}` : label;
}

function buildCartFromOrderItems(items = []) {
  return items.map((item, idx) => {
    const style = item.preparationStyle || null;
    const styleLower = String(style || "").trim().toLowerCase();
    const extras = (item.options || []).filter((o) => {
      const optLower = String(o || "").trim().toLowerCase();
      if (optLower.startsWith("style:")) return false;
      // Avoid repeating the preparation style under "Extras:"
      if (styleLower && optLower === styleLower) return false;
      // Extra lines keep addon name in options for pricing — don't show again
      if (isRedundantStandaloneExtraOption(item, o)) return false;
      return true;
    });
    const offer = isOfferItem(item);
    const inclusions = cleanOfferList(item.inclusions);
    const choices = cleanOfferList(item.choices);
    const drinks = cleanOfferList(item.drinks);
    const parts = [];
    if (item.size && item.size !== "Standard" && !isStandaloneExtraLine(item)) {
      parts.push(`Size: ${item.size}`);
    }
    if (style) parts.push(`${style}`);
    if (offer) {
      const offerModifier = buildOfferCartModifier({
        inclusions,
        choices,
        drinks,
      });
      if (offerModifier) parts.push(offerModifier);
    } else if (extras.length > 0) {
      parts.push(`Extras: ${extras.join(", ")}`);
    }
    return {
      id: item.menuItemId,
      name: item.name,
      productCode: item.productCode || "",
      category: offer ? OFFER_CATEGORY : item.category || "ITEMS",
      price: item.price,
      tax: item.tax,
      serviceCharge: item.serviceCharge || 0,
      qty: item.qty,
      size: item.size,
      sizes:
        item.sizes ||
        (item.size && item.size !== "Standard"
          ? String(item.size).split(", ").filter(Boolean)
          : []),
      preparationStyle: style,
      preparationStyleLabel: item.preparationStyleLabel || null,
      options: item.options || [],
      productType: item.productType === "BAR" ? "BAR" : "KITCHEN",
      isOffer: offer,
      inclusions,
      choices,
      drinks,
      choiceSelections: normalizeChoiceSelections(item.choiceSelections),
      customDataSelections: normalizeCustomDataSelections(
        item.customDataSelections,
      ),
      addonChoiceSelections: normalizeChoiceSelections(
        item.addonChoiceSelections,
      ),
      dressingSelections: normalizeDressingSelections(
        item.dressingSelections,
      ),
      customExtras: normalizeCustomExtras(item.customExtras),
      modifier: parts.length > 0 ? parts.join(" | ") : undefined,
      noteWithout: String(item.noteWithout || "").trim(),
      noteAdd: String(item.noteAdd || "").trim(),
      notes: String(item.notes || "").trim(),
      cartId: item.cartId || `r-${Date.now()}-${idx}`,
      groupSectionId: item.groupSectionId || null,
      seatNumber: normalizeCartSeatNumber(item.seatNumber),
    };
  });
}

function syncCartIdSeqFromItems(seqRef, items = []) {
  let max = Number(seqRef.current) || 0;
  for (const item of items) {
    const raw = String(item?.cartId || "");
    const legacyMatch = raw.match(/^c-(\d+)$/);
    if (legacyMatch) {
      max = Math.max(max, Number(legacyMatch[1]));
      continue;
    }
    const stampedMatch = raw.match(/^c-\d+-(\d+)$/);
    if (stampedMatch) {
      max = Math.max(max, Number(stampedMatch[1]));
    }
  }
  seqRef.current = max;
}

function nextCartId(seqRef) {
  seqRef.current += 1;
  return `c-${Date.now()}-${seqRef.current}`;
}

function mergeCartLines(prev, incomingLines, seqRef) {
  const next = [...prev];
  for (const line of incomingLines) {
    const idx = next.findIndex((item) => isSameCartLine(item, line));
    if (idx >= 0) {
      next[idx] = { ...next[idx], qty: next[idx].qty + line.qty };
    } else {
      next.push({
        ...line,
        cartId: line.cartId || nextCartId(seqRef),
      });
    }
  }
  return next;
}

export default function OrderPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex h-screen w-full flex-col items-center justify-center bg-surface-muted">
          <Loader2 className="h-8 w-8 animate-spin text-secondary" />
          <p className="mt-4 font-semibold text-muted-foreground">Loading menu...</p>
        </div>
      }
    >
      <OrderPageContent />
    </React.Suspense>
  );
}

function OrderPageContent() {
  useKeyboardAwareInputs();
  const params = useParams();
  const searchParams = useSearchParams();
  const { user: currentUser } = useAuth();
  const { openSalesNav } = useSalesNav();
  const router = useRouter();
  const { socket } = useSocket();
  const routeSessionId = params.sessionId;
  const [sessionId, setSessionId] = useState(routeSessionId);
  const [isSwitchingSession, setIsSwitchingSession] = useState(false);

  useEffect(() => {
    setSessionId(routeSessionId);
  }, [routeSessionId]);
  const isTakeAway = sessionId === "takeaway";
  const isStaffOrder = sessionId === "staff";
  const isDirectOrder = isTakeAway || isStaffOrder;
  const isLegacyNew = sessionId === "new";
  const isNoSession = isDirectOrder || isLegacyNew;
  const hasTableSession = !isNoSession;
  const queryOrderId = searchParams.get("orderId");
  const queryStaffId = searchParams.get("staffId") || "";
  const refreshPay = searchParams.get("refreshPay") === "1";
  const isFreshDirect = isDirectOrder && searchParams.get("fresh") === "1";
  const directOrderStorageKey = `direct-order-${sessionId}`;

  // Data states
  const [categories, setCategories] = useState(["All"]);
  const [menuItems, setMenuItems] = useState([]);
  const [globalTaxes, setGlobalTaxes] = useState([]);
  const [serviceTax, setServiceTax] = useState(null);
  const [sessionData, setSessionData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Existing states
  const [activeCategory, setActiveCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [cart, setCart] = useState([]);
  /** null = shared Table bucket; 1..guestCount = seat (target for newly added items) */
  const [activeSeatNumber, setActiveSeatNumber] = useState(null);
  /** Accordion keys collapsed by user; empty by default so Table + all seats start open */
  const [collapsedSeatKeys, setCollapsedSeatKeys] = useState(() => new Set());
  const seatAccordionInitRef = useRef(false);
  const [orderType, setOrderType] = useState("Dine-in");
  const [orderStatus, setOrderStatus] = useState("Draft");

  const [isOptionsModalOpen, setIsOptionsModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [editingCartItem, setEditingCartItem] = useState(null);
  const [variantQtyBySize, setVariantQtyBySize] = useState({});
  const [addonQtyById, setAddonQtyById] = useState({});
  const [selectedPreparationStyle, setSelectedPreparationStyle] = useState("");
  const [selectedOfferChoices, setSelectedOfferChoices] = useState([]);
  const [selectedOfferDrinks, setSelectedOfferDrinks] = useState([]);
  const [selectedOfferInclusions, setSelectedOfferInclusions] = useState([]);
  const [selectedProductChoices, setSelectedProductChoices] = useState({});
  /** { [groupIndex]: { [optName]: string } } */
  const [selectedProductSubOptions, setSelectedProductSubOptions] = useState({});
  /** { [variantKey]: { [groupIndex]: string[] } } */
  const [selectedVariantChoices, setSelectedVariantChoices] = useState({});
  /** { [variantKey]: { [groupIndex]: { [optName]: string } } } */
  const [selectedVariantSubOptions, setSelectedVariantSubOptions] = useState({});
  const [selectedVariantDressings, setSelectedVariantDressings] = useState({});
  const [selectedProductDressings, setSelectedProductDressings] = useState({});
  const [productSortOrder, setProductSortOrder] = useState("default");
  /** { [groupIndex]: string } single-select radio per custom-data group */
  const [selectedCustomData, setSelectedCustomData] = useState({});
  const [customExtraModal, setCustomExtraModal] = useState(null);
  const [customExtraName, setCustomExtraName] = useState("");
  const [customExtraPrice, setCustomExtraPrice] = useState("");
  const [customExtraQty, setCustomExtraQty] = useState("1");
  /** Cart line keys with Modified request inputs expanded */
  const [expandedModifiedRequestKeys, setExpandedModifiedRequestKeys] =
    useState(() => new Set());
  /** Cart line keys with action rows (Modified request, Custom item, Delete, Edit, Shift, qty) expanded */
  const [expandedCartActionsKeys, setExpandedCartActionsKeys] = useState(
    () => new Set(),
  );

  // New states
  const [isKitchenModalOpen, setIsKitchenModalOpen] = useState(false);
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestCountryCode, setGuestCountryCode] = useState("+1");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestTable, setGuestTable] = useState("");
  const [employees, setEmployees] = useState([]);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [staffOrderReason, setStaffOrderReason] = useState("");
  const [orderNote, setOrderNote] = useState("");
  const [appliedDiscount, setAppliedDiscount] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeOrder, setActiveOrder] = useState(null);
  const cartIdSeq = useRef(0);

  // Print State
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printType, setPrintType] = useState("customer"); // 'customer' | 'kot' | 'bar'
  const [isPrePaymentPrint, setIsPrePaymentPrint] = useState(false);
  const [isSplitPrintModalOpen, setIsSplitPrintModalOpen] = useState(false);
  const [printBillSlips, setPrintBillSlips] = useState(null);
  const [printOrderData, setPrintOrderData] = useState(null);
  const [printKotItems, setPrintKotItems] = useState([]);
  const [printTaxBreakdown, setPrintTaxBreakdown] = useState([]);
  const [restaurantDetails, setRestaurantDetails] = useState({
    name: "TASTY BITES",
  });
  const [redirectAfterPrint, setRedirectAfterPrint] = useState(false);
  const [pendingReleaseAfterPrint, setPendingReleaseAfterPrint] =
    useState(false);
  const [pendingLeaveAfterPrint, setPendingLeaveAfterPrint] = useState(false);
  const [serverName, setServerName] = useState("Server");
  const [kotCartFingerprint, setKotCartFingerprint] = useState(null);
  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);
  const [isReleasingTable, setIsReleasingTable] = useState(false);
  const [seatReleaseTarget, setSeatReleaseTarget] = useState(null); // { seatNumber, label }
  const [isReleasingSeat, setIsReleasingSeat] = useState(false);
  const sessionFloorIdRef = useRef(null);

  // Shift item & shared-table empty seat ordering states
  const [shiftTargetItem, setShiftTargetItem] = useState(null);
  const [shiftQty, setShiftQty] = useState(1);
  const [shiftTab, setShiftTab] = useState("SAME_TABLE"); // "SAME_TABLE" | "OTHER_TABLE"
  const [shiftTargetSeat, setShiftTargetSeat] = useState(null);
  const [shiftTargetTableId, setShiftTargetTableId] = useState("");
  const [shiftTargetSessionId, setShiftTargetSessionId] = useState("");
  const [shiftLinkOverflow, setShiftLinkOverflow] = useState(false);
  const [isShiftingItem, setIsShiftingItem] = useState(false);
  const [floorSnapshot, setFloorSnapshot] = useState({ tables: [], sessions: [] });
  const [isLoadingFloorSnapshot, setIsLoadingFloorSnapshot] = useState(false);
  const [isSeatNewCustomerOpen, setIsSeatNewCustomerOpen] = useState(false);
  const [newCustomerSeats, setNewCustomerSeats] = useState([]);
  const [newCustomerCount, setNewCustomerCount] = useState(1);
  const [isSeatingNewCustomer, setIsSeatingNewCustomer] = useState(false);
  const [isAdjustSeatsOpen, setIsAdjustSeatsOpen] = useState(false);
  const [adjustTableSeats, setAdjustTableSeats] = useState(4);
  const [adjustGuestCount, setAdjustGuestCount] = useState(1);
  const [isSavingSeatAdjust, setIsSavingSeatAdjust] = useState(false);
  const [isMoveOrderOpen, setIsMoveOrderOpen] = useState(false);
  const [moveTargetTableId, setMoveTargetTableId] = useState("");
  const [moveTargetSessionId, setMoveTargetSessionId] = useState("");
  const [moveTargetSeat, setMoveTargetSeat] = useState(1);
  const [isMovingOrder, setIsMovingOrder] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferView, setTransferView] = useState("SELECT"); // "SELECT" | "CONFIRM"
  const [transferCandidates, setTransferCandidates] = useState([]);
  const [isLoadingTransferCandidates, setIsLoadingTransferCandidates] =
    useState(false);
  const [pendingTransferEmployee, setPendingTransferEmployee] = useState(null);
  const [isTransferringTable, setIsTransferringTable] = useState(false);

  // View / layout states (persisted for staff preference)
  const [panelLayout, setPanelLayout] = useState("3"); // '2' | '3'
  const [gridCols, setGridCols] = useState(4); // 2 | 3 | 4
  const [hideProductImages, setHideProductImages] = useState(false);
  const [hideOptionPrices, setHideOptionPrices] = useState(false);
  const [hideOptionQty, setHideOptionQty] = useState(false);
  const [savingHideOptionQty, setSavingHideOptionQty] = useState(false);
  const [draftCustomizations, setDraftCustomizations] = useState([]);
  const [activeDraftId, setActiveDraftId] = useState(null);
  const [heads, setHeads] = useState([{ _id: "all", name: "All" }]);
  const [productHeads, setProductHeads] = useState([]);
  const [activeHead, setActiveHead] = useState("All");
  const [selectedHeadCategoryId, setSelectedHeadCategoryId] = useState(null);
  const [offers, setOffers] = useState([]);
  const [activeDayDiscounts, setActiveDayDiscounts] = useState([]);
  const [dayDiscountContext, setDayDiscountContext] = useState(() =>
    getTodayDayContext(),
  );
  const [todaySpecials, setTodaySpecials] = useState([]);
  const DAY_DISCOUNT_HEAD = "__DAY_DISCOUNT__";
  const TODAY_SPECIAL_HEAD = "__TODAY_SPECIAL__";
  const [isClearOrderModalOpen, setIsClearOrderModalOpen] = useState(false);
  const layoutPrefsLoaded = useRef(false);

  const useHeadsNav = true; // heads always available in 2 + 3 panel
  const useCategoryNav = panelLayout === "2"; // category dropdown in 2-panel search row
  const useCategoryFilter = true; // both panels filter by category
  const useHeadsFilter = true; // both panels filter by head

  const TILE_PALETTE = [
    {
      bg: "bg-emerald-50 hover:bg-emerald-100 border-emerald-200",
      code: "bg-emerald-600 text-white",
    },
    {
      bg: "bg-secondary-soft hover:bg-sky-100 border-sky-200",
      code: "bg-secondary text-white",
    },
    {
      bg: "bg-amber-50 hover:bg-amber-100 border-amber-200",
      code: "bg-amber-700 text-white",
    },
    {
      bg: "bg-indigo-50 hover:bg-indigo-100 border-indigo-200",
      code: "bg-indigo-600 text-white",
    },
    {
      bg: "bg-rose-50 hover:bg-rose-100 border-rose-200",
      code: "bg-rose-600 text-white",
    },
    {
      bg: "bg-teal-50 hover:bg-teal-100 border-teal-200",
      code: "bg-teal-700 text-white",
    },
    {
      bg: "bg-primary-soft hover:bg-primary-soft border-primary/35",
      code: "bg-primary text-white",
    },
    {
      bg: "bg-violet-50 hover:bg-violet-100 border-violet-200",
      code: "bg-violet-600 text-white",
    },
    {
      bg: "bg-cyan-50 hover:bg-cyan-100 border-cyan-200",
      code: "bg-cyan-700 text-white",
    },
    {
      bg: "bg-fuchsia-50 hover:bg-fuchsia-100 border-fuchsia-200",
      code: "bg-fuchsia-600 text-white",
    },
  ];

  const getTileTheme = (key) => {
    const str = String(key || "");
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
      hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return TILE_PALETTE[hash % TILE_PALETTE.length];
  };

  // 3-panel center column is narrower — ramp column counts more gently.
  const productGridClass =
    panelLayout === "3"
      ? gridCols === 4
        ? "grid grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 p-3 gap-2.5"
        : gridCols === 3
          ? "grid grid-cols-2 xl:grid-cols-3 p-3 gap-2.5"
          : "grid grid-cols-2 p-3 gap-2.5"
      : gridCols === 4
        ? "grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 p-3 gap-2.5"
        : gridCols === 3
          ? "grid grid-cols-2 md:grid-cols-3 p-3 gap-2.5"
          : "grid grid-cols-2 p-3 gap-2.5";

  const headIconMap = {
    Breakfast: Coffee,
    Brunch: Sandwich,
    Lunch: Pizza,
    Dinner: UtensilsCrossed,
    "Kids Menu": User,
    Beverages: Coffee,
    Desserts: Cake,
    "Bar & Cocktails": Wine,
    Offer: Tag,
  };

  const getHeadIcon = (headName) => {
    if (headName === "All")
      return <LayoutGrid className="w-6 h-6" strokeWidth={1.5} />;
    if (headName === "Offer")
      return <Tag className="w-6 h-6" strokeWidth={1.5} />;
    const Icon = headIconMap[headName] || Utensils;
    return <Icon className="w-6 h-6" strokeWidth={1.5} />;
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem("sales-order-layout");
      if (raw) {
        const prefs = JSON.parse(raw);
        if (prefs.panelLayout === "2" || prefs.panelLayout === "3") {
          setPanelLayout(prefs.panelLayout);
        }
        if ([2, 3, 4].includes(Number(prefs.gridCols))) {
          setGridCols(Number(prefs.gridCols));
        }
        if (typeof prefs.hideProductImages === "boolean") {
          setHideProductImages(prefs.hideProductImages);
        }
        if (typeof prefs.hideOptionPrices === "boolean") {
          setHideOptionPrices(prefs.hideOptionPrices);
        }
      }
    } catch {
      /* ignore */
    }
    layoutPrefsLoaded.current = true;
  }, []);

  useEffect(() => {
    if (!layoutPrefsLoaded.current || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        "sales-order-layout",
        JSON.stringify({
          panelLayout,
          gridCols,
          hideProductImages,
          hideOptionPrices,
        }),
      );
    } catch {
      /* ignore */
    }
  }, [panelLayout, gridCols, hideProductImages, hideOptionPrices]);

  const setPanelLayoutMode = (mode) => {
    setPanelLayout(mode);
    // Narrower menu column in 3-panel — default to 2 tile columns.
    if (mode === "3") {
      setGridCols(2);
    }
  };

  const isOfferActive = (offer) => {
    if (!offer || offer.status === false) return false;
    // Validity window checked when adding; list shows status=true offers
    return true;
  };

  const isOfferInDateRange = (offer) => {
    if (!offer) return false;
    const now = Date.now();
    if (offer.validFrom && new Date(offer.validFrom).getTime() > now)
      return false;
    if (offer.validTo && new Date(offer.validTo).getTime() < now) return false;
    return true;
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [
          catRes,
          prodRes,
          taxRes,
          serviceTaxRes,
          headRes,
          phRes,
          offerRes,
          dayDiscountRes,
          todaySpecialRes,
        ] = await Promise.all([
          fetch("/api/menu/categories?active=1"),
          fetch("/api/menu/products?active=1"),
          fetch("/api/tax"),
          fetch("/api/tax/servicetax?active=1"),
          fetch("/api/menu/heads?active=1"),
          fetch("/api/menu/product-heads?active=1"),
          fetch("/api/menu/offers?active=1"),
          employeeFetch("/api/sales/day-discount?activeToday=true"),
          employeeFetch("/api/sales/today-special?activeToday=1"),
        ]);
        const catJson = await catRes.json();
        const prodJson = await prodRes.json();
        const taxJson = await taxRes.json();
        const serviceTaxJson = await serviceTaxRes.json();
        const headJson = await headRes.json();
        const phJson = await phRes.json();
        const offerJson = await offerRes.json();
        const dayDiscountJson = await dayDiscountRes.json();
        const todaySpecialJson = await todaySpecialRes.json();

        if (todaySpecialJson?.success) {
          setTodaySpecials(todaySpecialJson.data?.specials || []);
        }

        if (dayDiscountJson?.success) {
          setActiveDayDiscounts(dayDiscountJson.data?.rules || []);
          if (dayDiscountJson.data?.context) {
            setDayDiscountContext(dayDiscountJson.data.context);
          }
        }

        if (catJson.success) {
          const cats = (catJson.data || [])
            .filter((c) => String(c.status || "Active") !== "Inactive")
            .map((c) => c.name);
          setCategories(["All", ...cats]);
        }
        if (prodJson.success) {
          setMenuItems(
            (prodJson.data || []).filter((p) => {
              const productActive = String(p.status || "Active") !== "Inactive";
              const categoryActive =
                String(p.category?.status || "Active") !== "Inactive";
              return productActive && categoryActive;
            }),
          );
        }
        if (taxJson.success) {
          setGlobalTaxes(taxJson.data.filter((t) => t.status === "Active"));
        }
        if (serviceTaxJson.success) {
          const list = Array.isArray(serviceTaxJson.data)
            ? serviceTaxJson.data
            : [];
          setServiceTax(
            list.find((t) => t.status === "Active") || list[0] || null,
          );
        }
        if (headJson.success) {
          const menuHeads = (headJson.data || [])
            .filter(
              (h) =>
                String(h.name).toLowerCase() !== "offer" &&
                String(h.status || "Active") !== "Inactive",
            )
            .sort((a, b) => {
              const orderA = Number(a?.displayOrder) || 0;
              const orderB = Number(b?.displayOrder) || 0;
              if (orderA > 0 && orderB > 0) return orderA - orderB;
              if (orderA > 0) return -1;
              if (orderB > 0) return 1;
              return String(a?.name || "").localeCompare(
                String(b?.name || ""),
                undefined,
                { numeric: true, sensitivity: "base" },
              );
            });
          setHeads([
            { _id: "all", name: "All" },
            ...menuHeads,
            { _id: "offer", name: "Offer" },
          ]);
        } else {
          setHeads([
            { _id: "all", name: "All" },
            { _id: "offer", name: "Offer" },
          ]);
        }
        if (phJson.success) {
          setProductHeads(
            (phJson.data || []).filter(
              (ph) =>
                String(ph.status || "Active") !== "Inactive" &&
                String(ph.head?.status || "Active") !== "Inactive",
            ),
          );
        }
        if (offerJson.success) {
          setOffers(Array.isArray(offerJson.data) ? offerJson.data : []);
        }

        if (isStaffOrder) {
          const empRes = await fetch("/api/sales/employees");
          const empJson = await empRes.json();
          if (empJson.success) {
            setEmployees(empJson.data || []);
          }
        }

        // Fetch session and existing order data for table orders
        if (hasTableSession) {
          const sessionRes = await fetch(
            `/api/sales/sessions?sessionId=${routeSessionId}`,
          );
          const sessionJson = await sessionRes.json();
          if (sessionJson.success && sessionJson.data) {
            const currentSession = sessionJson.data;
            const tableNumber =
              currentSession.tableNumber ||
              currentSession.tableNumbers ||
              currentSession.primaryTable?.tableNumber ||
              null;
            const floorName =
              currentSession.floor?.name || currentSession.floorName || null;
            const sessionFloorId = persistSalesFloorId(
              currentSession.floorId ||
              currentSession.floor?._id ||
              currentSession.floor,
            );
            if (sessionFloorId) sessionFloorIdRef.current = sessionFloorId;
            setSessionData({
              ...currentSession,
              tableNumber,
              floorName,
              floorId: sessionFloorId,
            });
            if (tableNumber) setGuestTable(tableNumber);
          }

          // Fetch existing order for this session
          const orderRes = await fetch(
            `/api/orders/employee?sessionId=${routeSessionId}`,
          );
          const orderJson = await orderRes.json();
          if (orderJson.success && orderJson.data) {
            const existingOrder = orderJson.data;
            setActiveOrder(existingOrder);
            const orderFloorId = persistSalesFloorId(
              existingOrder.floorId || existingOrder.floor,
            );
            if (orderFloorId && !sessionFloorIdRef.current) {
              sessionFloorIdRef.current = orderFloorId;
            }
            setOrderStatus(existingOrder.status);
            setOrderNote(existingOrder.specialNote || "");
            if (existingOrder.partyName || existingOrder.guestName) {
              setGuestName(existingOrder.partyName || existingOrder.guestName);
            }
            if (existingOrder.contactNumber) {
              setGuestPhone(existingOrder.contactNumber);
            }
            if (existingOrder.guestCountryCode) {
              setGuestCountryCode(existingOrder.guestCountryCode);
            }
            if (existingOrder.guestEmail) {
              setGuestEmail(existingOrder.guestEmail);
            }

            const restoredCart = buildCartFromOrderItems(existingOrder.items);
            syncCartIdSeqFromItems(cartIdSeq, restoredCart);
            setCart(restoredCart);
            setKotCartFingerprint(getCartFingerprint(restoredCart));

            if (existingOrder.discountCode) {
              // Note: We don't have the full discount object, but we have the code and amount
              setAppliedDiscount({
                code: existingOrder.discountCode,
                value: existingOrder.discountTotal,
                type: "$",
              });
            }
          }
        } else if (isDirectOrder) {
          if (isFreshDirect) {
            sessionStorage.removeItem(directOrderStorageKey);
            try {
              if (isTakeAway) {
                router.replace("/sales/orders/takeaway");
              } else if (isStaffOrder) {
                const next = queryStaffId
                  ? `/sales/orders/staff?staffId=${encodeURIComponent(queryStaffId)}`
                  : "/sales/orders/staff";
                router.replace(next);
              }
            } catch {
              /* ignore */
            }
          } else {
            const resumeId =
              queryOrderId ||
              sessionStorage.getItem(directOrderStorageKey) ||
              "";
            if (resumeId) {
              const orderRes = await fetch(
                `/api/orders/employee?orderId=${resumeId}`,
              );
              const orderJson = await orderRes.json();
              if (orderJson.success && orderJson.data) {
                const existingOrder = orderJson.data;
                if (!isOpenDirectOrderStatus(existingOrder)) {
                  sessionStorage.removeItem(directOrderStorageKey);
                } else {
                  sessionStorage.setItem(
                    directOrderStorageKey,
                    String(existingOrder._id),
                  );
                  setActiveOrder(existingOrder);
                  setOrderStatus(existingOrder.status);
                  setOrderNote(existingOrder.specialNote || "");
                  if (existingOrder.partyName || existingOrder.guestName) {
                    setGuestName(
                      existingOrder.partyName || existingOrder.guestName,
                    );
                  }
                  if (existingOrder.contactNumber) {
                    setGuestPhone(existingOrder.contactNumber);
                  }
                  if (existingOrder.guestCountryCode) {
                    setGuestCountryCode(existingOrder.guestCountryCode);
                  }
                  if (existingOrder.guestEmail) {
                    setGuestEmail(existingOrder.guestEmail);
                  }
                  if (existingOrder.staffFor) {
                    setSelectedStaffId(String(existingOrder.staffFor));
                  }
                  if (existingOrder.staffOrderReason) {
                    setStaffOrderReason(existingOrder.staffOrderReason);
                  }
                  const restoredCart = buildCartFromOrderItems(
                    existingOrder.items,
                  );
                  syncCartIdSeqFromItems(cartIdSeq, restoredCart);
                  setCart(restoredCart);
                  setKotCartFingerprint(getCartFingerprint(restoredCart));
                }
              } else {
                sessionStorage.removeItem(directOrderStorageKey);
              }
            }
          }
        }
      } catch (err) {
        toast.error("Failed to load order data");
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, [
    routeSessionId,
    isDirectOrder,
    isFreshDirect,
    isTakeAway,
    isStaffOrder,
    hasTableSession,
    queryOrderId,
    queryStaffId,
    directOrderStorageKey,
    router,
  ]);

  useEffect(() => {
    setServerName(formatOrderServerName(activeOrder, currentUser));
  }, [currentUser, activeOrder]);

  const seatCount = hasTableSession
    ? Math.max(1, Math.floor(Number(sessionData?.guestCount) || 1))
    : 0;

  const sessionSeatNumbers = useMemo(
    () =>
      hasTableSession
        ? getSessionDisplaySeatNumbers(sessionData, seatCount)
        : [],
    [hasTableSession, sessionData, seatCount],
  );

  useEffect(() => {
    if (!hasTableSession) {
      seatAccordionInitRef.current = false;
      setActiveSeatNumber(null);
      setCollapsedSeatKeys(new Set());
      return;
    }
    if (!seatAccordionInitRef.current) {
      seatAccordionInitRef.current = true;
      setActiveSeatNumber(sessionSeatNumbers[0] ?? 1);
      return;
    }
    if (
      activeSeatNumber != null &&
      !sessionSeatNumbers.includes(activeSeatNumber)
    ) {
      setActiveSeatNumber(sessionSeatNumbers[0] ?? null);
    }
  }, [hasTableSession, sessionSeatNumbers, activeSeatNumber]);

  useEffect(() => {
    if (!isStaffOrder || !queryStaffId || employees.length === 0) return;
    const emp = employees.find(
      (e) => String(e.id || e._id) === String(queryStaffId),
    );
    if (!emp) return;
    setSelectedStaffId(String(emp.id || emp._id));
    if (emp.name) setGuestName(emp.name);
  }, [isStaffOrder, queryStaffId, employees]);

  useEffect(() => {
    if (!isStaffOrder || selectedStaffId || employees.length === 0) return;
    if (queryStaffId) return;
    const myId = String(currentUser?._id || currentUser?.id || "");
    if (!myId) return;
    const me = employees.find((emp) => String(emp.id || emp._id) === myId);
    if (me) {
      setSelectedStaffId(String(me.id || me._id));
      if (me.name) setGuestName(me.name);
    }
  }, [isStaffOrder, employees, currentUser, selectedStaffId, queryStaffId]);

  useEffect(() => {
    if (!isStaffOrder) return;
    const emp = employees.find(
      (e) => String(e.id || e._id) === String(selectedStaffId),
    );
    setAppliedDiscount(buildStaffDiscountState(emp?.staffDiscount, emp?.name));
    if (emp?.name) setGuestName(emp.name);
  }, [isStaffOrder, selectedStaffId, employees]);

  const fetchOrderOnly = useCallback(async () => {
    if (isNoSession) {
      const savedOrderId = sessionStorage.getItem(directOrderStorageKey);
      if (!savedOrderId) return;
      try {
        const orderRes = await fetch(
          `/api/orders/employee?orderId=${savedOrderId}`,
        );
        const orderJson = await orderRes.json();
        if (orderJson.success && orderJson.data) {
          const existingOrder = orderJson.data;
          if (!isOpenDirectOrderStatus(existingOrder)) {
            sessionStorage.removeItem(directOrderStorageKey);
            setActiveOrder(existingOrder);
            setOrderStatus(existingOrder.status);
            return;
          }
          setActiveOrder(existingOrder);
          setOrderStatus(existingOrder.status);
        }
      } catch (err) {
        console.error(err);
      }
      return;
    }
    try {
      const orderRes = await fetch(
        `/api/orders/employee?sessionId=${sessionId}`,
      );
      const orderJson = await orderRes.json();
      if (orderJson.success && orderJson.data) {
        const existingOrder = orderJson.data;
        setActiveOrder(existingOrder);
        setOrderStatus(existingOrder.status);
      }
    } catch (err) {
      console.error(err);
    }
  }, [sessionId, isNoSession, directOrderStorageKey]);

  useEffect(() => {
    if (!refreshPay) return;
    fetchOrderOnly().finally(() => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("refreshPay");
      const qs = params.toString();
      router.replace(
        qs ? `/sales/orders/${sessionId}?${qs}` : `/sales/orders/${sessionId}`,
        { scroll: false },
      );
    });
  }, [refreshPay, fetchOrderOnly, router, sessionId, searchParams]);

  useEffect(() => {
    const handleReconnect = () => {
      fetchOrderOnly();
    };

    window.addEventListener("socket:reconnect", handleReconnect);

    if (socket) {
      socket.on("order:updated", fetchOrderOnly);
      socket.on("payment:completed", fetchOrderOnly);
    }

    return () => {
      window.removeEventListener("socket:reconnect", handleReconnect);
      if (socket) {
        socket.off("order:updated", fetchOrderOnly);
        socket.off("payment:completed", fetchOrderOnly);
      }
    };
  }, [socket, fetchOrderOnly]);

  const hasSearchQuery = searchQuery.trim().length > 0;
  const searchLower = searchQuery.trim().toLowerCase();

  const sortMenuProducts = (items) =>
    [...items].sort((a, b) => {
      if (productSortOrder === "asc") {
        return String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          numeric: true,
          sensitivity: "base",
        });
      }
      if (productSortOrder === "desc") {
        return String(b.name || "").localeCompare(String(a.name || ""), undefined, {
          numeric: true,
          sensitivity: "base",
        });
      }
      if (productSortOrder === "newest") {
        const timeA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (timeA || timeB) return timeB - timeA;
        return String(b?._id || "").localeCompare(String(a?._id || ""));
      }
      // Default: sort by admin product displayOrder (positive numbers first, ascending)
      const orderA = Number(a?.displayOrder) || 0;
      const orderB = Number(b?.displayOrder) || 0;
      if (orderA > 0 && orderB > 0) return orderA - orderB;
      if (orderA > 0) return -1;
      if (orderB > 0) return 1;
      return 0;
    });

  const filteredProducts = sortMenuProducts(
    menuItems.filter((p) => {
      if (hasSearchQuery) {
        return (
          p.name?.toLowerCase().includes(searchLower) ||
          p.productCode?.toLowerCase().includes(searchLower)
        );
      }
      if (activeHead === "Offer") return false;
      let matchesHead = true;
      if (useHeadsFilter && activeHead !== "All") {
        const ph = productHeads.find((h) => h.head?.name === activeHead);
        if (ph) {
          matchesHead = ph.categories.some((c) => c.products.includes(p._id));
        } else {
          matchesHead = false;
        }
      }
      const matchesCat = useCategoryFilter
        ? activeCategory === "All" ||
        (p.category && p.category.name === activeCategory)
        : true;
      return matchesHead && matchesCat;
    }),
  );

  const filteredOffers = offers.filter((offer) => {
    if (!isOfferActive(offer)) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const haystack = [
      offer.name,
      ...(offer.inclusions || []),
      ...(offer.choices || []),
      ...(offer.drinks || []),
      ...(offer.taxData?.taxNames || []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  const calculateOfferTax = (offer, basePrice) => {
    const price = Number(basePrice) || 0;
    if (offer?.taxData) {
      const pct = Number(offer.taxData.totalPercentage) || 0;
      const fixed = Number(offer.taxData.totalFixed) || 0;
      return (price * pct) / 100 + fixed;
    }
    return calculateItemTax(offer, price);
  };

  const calculateItemTax = (item, basePrice) => {
    let taxesToUse =
      item.taxes && Array.isArray(item.taxes) && item.taxes.length > 0
        ? item.taxes
        : globalTaxes;
    if (!taxesToUse || taxesToUse.length === 0) return 0;

    const pctTaxes = taxesToUse
      .filter((t) => t?.type?.toLowerCase().includes("percent"))
      .reduce((sum, t) => sum + (t.value || 0), 0);
    const fixedTaxes = taxesToUse
      .filter((t) => t?.type && !t.type.toLowerCase().includes("percent"))
      .reduce((sum, t) => sum + (t.value || 0), 0);
    return (basePrice * pctTaxes) / 100 + fixedTaxes;
  };

  const calculateItemDiscount = (item, basePrice) => {
    const dayRule = resolveProductDayDiscount(item, activeDayDiscounts);
    if (dayRule) {
      return calcDayDiscountAmount(basePrice, dayRule);
    }
    if (
      item.discount &&
      item.discount.status === "Active" &&
      item.discountActive !== false
    ) {
      if (item.discount.discountType === "percent") {
        return basePrice * (item.discount.value / 100);
      } else {
        return item.discount.value;
      }
    }
    return 0;
  };

  const generateTaxBreakdown = () => {
    // Receipt shows a single HST line with the combined tax total (not per-component %)
    let hstTotal = 0;
    cart.forEach((item) => {
      const taxesToUse =
        item.taxes && Array.isArray(item.taxes) && item.taxes.length > 0
          ? item.taxes
          : globalTaxes;
      if (!taxesToUse) return;
      taxesToUse.forEach((t) => {
        const lineBase = getItemLineTotal(item);
        const amount =
          t.type && t.type.toLowerCase().includes("percent")
            ? lineBase * (t.value / 100)
            : t.value * item.qty;
        hstTotal += amount;
      });
    });
    if (hstTotal <= 0) return [];
    return [{ name: "HST", amount: hstTotal }];
  };

  const closeOptionsModal = () => {
    setIsOptionsModalOpen(false);
    setSelectedProduct(null);
    setEditingCartItem(null);
    setSelectedPreparationStyle("");
    setVariantQtyBySize({});
    setAddonQtyById({});
    setSelectedOfferChoices([]);
    setSelectedOfferDrinks([]);
    setSelectedOfferInclusions([]);
    setSelectedProductChoices({});
    setSelectedProductSubOptions({});
    setSelectedVariantChoices({});
    setSelectedVariantSubOptions({});
    setSelectedVariantDressings({});
    setSelectedProductDressings({});
    setSelectedCustomData({});
    setDraftCustomizations([]);
    setActiveDraftId(null);
  };

  const resetModalSelectionsOnly = () => {
    const styles = (selectedProduct?.preparationStyles || []).filter(Boolean);
    setSelectedPreparationStyle(styles.length === 1 ? styles[0] : "");
    setVariantQtyBySize({});
    setAddonQtyById({});
    setSelectedProductChoices({});
    setSelectedProductSubOptions({});
    setSelectedVariantChoices({});
    setSelectedVariantSubOptions({});
    setSelectedVariantDressings({});
    setSelectedProductDressings({});
    setSelectedCustomData({});
    setActiveDraftId(null);
  };

  const handleOpenOptions = (item) => {
    setEditingCartItem(null);
    setSelectedProduct(item);
    setVariantQtyBySize({});
    setAddonQtyById({});
    const styles = (item.preparationStyles || []).filter(Boolean);
    setSelectedPreparationStyle(styles.length === 1 ? styles[0] : "");
    setSelectedOfferChoices([]);
    setSelectedOfferDrinks([]);
    setSelectedOfferInclusions([]);
    setSelectedProductChoices({});
    setSelectedProductSubOptions({});
    setSelectedVariantChoices({});
    setSelectedVariantSubOptions({});
    setSelectedVariantDressings({});
    setSelectedProductDressings({});
    setSelectedCustomData({});
    setIsOptionsModalOpen(true);
  };

  const handleOpenOfferOptions = (offer) => {
    setEditingCartItem(null);
    setSelectedProduct({ ...offer, isOffer: true });
    setVariantQtyBySize({});
    setAddonQtyById({});
    setSelectedPreparationStyle("");
    const inclusions = cleanOfferList(offer.inclusions);
    const choices = cleanOfferList(offer.choices);
    const drinks = cleanOfferList(offer.drinks);
    setSelectedOfferInclusions(inclusions);
    setSelectedOfferChoices(choices.length === 1 ? choices : []);
    setSelectedOfferDrinks(drinks.length === 1 ? drinks : []);
    setSelectedProductChoices({});
    setSelectedProductSubOptions({});
    setSelectedVariantChoices({});
    setSelectedVariantSubOptions({});
    setSelectedVariantDressings({});
    setSelectedProductDressings({});
    setSelectedCustomData({});
    setIsOptionsModalOpen(true);
  };

  const findCatalogEntryForCartItem = (item) => {
    if (!item) return null;
    if (isOfferItem(item)) {
      const offer = offers.find((o) => String(o._id) === String(item.id));
      return offer ? { ...offer, isOffer: true } : null;
    }
    if (item.isTodaySpecial) {
      const special = todaySpecials.find(
        (s) => String(s._id) === String(item.id),
      );
      if (special) {
        return {
          ...special,
          isTodaySpecial: true,
          category: { name: "Today Special" },
        };
      }
    }
    const menuMatch = menuItems.find(
      (p) => String(p._id) === String(item.id),
    );
    if (menuMatch) return menuMatch;
    const specialFallback = todaySpecials.find(
      (s) => String(s._id) === String(item.id),
    );
    if (specialFallback) {
      return {
        ...specialFallback,
        isTodaySpecial: true,
        category: { name: "Today Special" },
      };
    }
    return null;
  };

  const canEditCartItem = (item) => {
    const entry = findCatalogEntryForCartItem(item);
    if (!entry) return false;
    return isOfferItem(item)
      ? offerNeedsOptions(entry)
      : productNeedsOptions(entry);
  };

  const handleEditCartItem = (item) => {
    const catalogEntry = findCatalogEntryForCartItem(item);
    if (!catalogEntry) {
      toast.error("Item options are no longer available");
      return;
    }

    setEditingCartItem(item);
    setSelectedProduct(catalogEntry);

    if (isOfferItem(item)) {
      setVariantQtyBySize({});
      setAddonQtyById({});
      setSelectedPreparationStyle("");
      setSelectedOfferInclusions(cleanOfferList(item.inclusions));
      setSelectedOfferChoices(cleanOfferList(item.choices).slice(0, 1));
      setSelectedOfferDrinks(cleanOfferList(item.drinks).slice(0, 1));
      setSelectedProductChoices({});
      setSelectedProductSubOptions({});
      setSelectedVariantChoices({});
      setSelectedVariantSubOptions({});
      setSelectedVariantDressings({});
      setSelectedCustomData({});
      setIsOptionsModalOpen(true);
      return;
    }

    setSelectedOfferInclusions([]);
    setSelectedOfferChoices([]);
    setSelectedOfferDrinks([]);

    if (isStandaloneExtraLine(item)) {
      const matchedAddon = (catalogEntry.addons || []).find(
        (a) =>
          a.name === item.name ||
          (Array.isArray(item.options) && item.options.includes(a.name)),
      );
      if (matchedAddon) {
        const addonKey = getAddonKey(matchedAddon);
        const nestedGroups = normalizeChoiceOptions(matchedAddon.choiceOptions);
        const savedAddonGroups = normalizeChoiceSelections(
          item.addonChoiceSelections,
        );
        const choicesByGroup = {};
        nestedGroups.forEach((group, groupIndex) => {
          const savedGroup = savedAddonGroups.find(
            (g) => g.name.toLowerCase() === group.name.toLowerCase(),
          );
          if (savedGroup) {
            const qtyMap = {};
            savedGroup.subChoices.forEach((sub) => {
              const opt = group.subChoices.find(
                (o) => getSubChoiceName(o).toLowerCase() === sub.name.toLowerCase(),
              );
              if (opt) {
                qtyMap[getSubChoiceName(opt)] = Math.max(1, Number(sub.qty) || 1);
              }
            });
            choicesByGroup[groupIndex] = qtyMap;
          }
        });
        setAddonQtyById({
          [addonKey]: {
            qty: Math.max(1, Number(item.qty) || 1),
            addon: matchedAddon,
            choicesByGroup,
          },
        });
      } else {
        setAddonQtyById({});
      }
      setVariantQtyBySize({});
      setSelectedPreparationStyle("");
      setSelectedProductChoices({});
      setSelectedProductSubOptions({});
      setSelectedVariantChoices({});
      setSelectedVariantSubOptions({});
      setSelectedVariantDressings({});
      setSelectedProductDressings({});
      setSelectedCustomData({});
      setIsOptionsModalOpen(true);
      return;
    }

    const nextLinkedAddons = {};
    if (item.groupSectionId && Array.isArray(catalogEntry.addons)) {
      const itemSeat = normalizeCartSeatNumber(item.seatNumber);
      const linkedExtras = cart.filter(
        (c) =>
          isStandaloneExtraLine(c) &&
          c.groupSectionId === item.groupSectionId &&
          normalizeCartSeatNumber(c.seatNumber) === itemSeat,
      );
      linkedExtras.forEach((ex) => {
        const matchedAddon = catalogEntry.addons.find(
          (a) =>
            String(a.name || "").toLowerCase() ===
              String(ex.name || "").toLowerCase() ||
            (Array.isArray(ex.options) && ex.options.includes(a.name)),
        );
        if (!matchedAddon) return;
        const addonKey = getAddonKey(matchedAddon);
        const nestedGroups = normalizeChoiceOptions(matchedAddon.choiceOptions);
        const savedAddonGroups = normalizeChoiceSelections(
          ex.addonChoiceSelections,
        );
        const choicesByGroup = {};
        nestedGroups.forEach((group, groupIndex) => {
          const savedGroup = savedAddonGroups.find(
            (g) => g.name.toLowerCase() === group.name.toLowerCase(),
          );
          if (savedGroup) {
            const qtyMap = {};
            savedGroup.subChoices.forEach((sub) => {
              const opt = group.subChoices.find(
                (o) => getSubChoiceName(o).toLowerCase() === sub.name.toLowerCase(),
              );
              if (opt) {
                qtyMap[getSubChoiceName(opt)] = Math.max(1, Number(sub.qty) || 1);
              }
            });
            choicesByGroup[groupIndex] = qtyMap;
          }
        });
        const existingEntry = nextLinkedAddons[addonKey];
        nextLinkedAddons[addonKey] = {
          qty:
            (existingEntry?.qty || 0) + Math.max(1, Number(ex.qty) || 1),
          addon: matchedAddon,
          choicesByGroup:
            Object.keys(choicesByGroup).length > 0
              ? choicesByGroup
              : existingEntry?.choicesByGroup || {},
        };
      });
    }
    setAddonQtyById(nextLinkedAddons);
    setSelectedPreparationStyle(item.preparationStyle || "");

    const nextCustomData = {};
    const savedCustomGroups = normalizeCustomDataSelections(
      item.customDataSelections,
    );
    normalizeCustomData(catalogEntry.customData).forEach((group, groupIndex) => {
      const savedGroup = savedCustomGroups.find(
        (g) => g.name.toLowerCase() === group.name.toLowerCase(),
      );
      const picked = savedGroup?.subChoices?.[0];
      if (picked) {
        const matchedChoice = group.subChoices.find(
          (c) => c.toLowerCase() === picked.toLowerCase(),
        );
        if (matchedChoice) nextCustomData[groupIndex] = matchedChoice;
      }
    });
    setSelectedCustomData(nextCustomData);

    const savedChoiceGroups = normalizeChoiceSelections(item.choiceSelections);
    const nextProductChoices = {};
    const nextProductSubOptions = {};
    normalizeChoiceOptions(catalogEntry.choiceOptions).forEach(
      (group, groupIndex) => {
        const savedGroup = savedChoiceGroups.find(
          (g) => g.name.toLowerCase() === group.name.toLowerCase(),
        );
        if (savedGroup) {
          const picked = [];
          const subMap = {};
          savedGroup.subChoices.forEach((sub) => {
            const opt = group.subChoices.find(
              (o) => o.name.toLowerCase() === sub.name.toLowerCase(),
            );
            if (opt) {
              picked.push(opt.name);
              if (sub.subOption) subMap[opt.name] = sub.subOption;
            }
          });
          if (picked.length > 0) nextProductChoices[groupIndex] = picked;
          if (Object.keys(subMap).length > 0) nextProductSubOptions[groupIndex] = subMap;
        }
      },
    );
    setSelectedProductChoices(nextProductChoices);
    setSelectedProductSubOptions(nextProductSubOptions);

    const nextVariantQty = {};
    const nextVariantChoices = {};
    const nextVariantSubOptions = {};
    const nextVariantDressings = {};
    const savedDressingGroups = normalizeDressingSelections(
      item.dressingSelections,
    );
    if (
      Array.isArray(catalogEntry.variants) &&
      catalogEntry.variants.length > 0
    ) {
      const variantIdx = catalogEntry.variants.findIndex(
        (v) =>
          String(v.size || "").toLowerCase() ===
          String(item.size || "").toLowerCase(),
      );
      if (variantIdx >= 0) {
        const variant = catalogEntry.variants[variantIdx];
        const variantKey = getVariantKey(variant, variantIdx);
        nextVariantQty[variantKey] = Math.max(1, Number(item.qty) || 1);

        const variantChoiceMap = {};
        const variantSubMap = {};
        normalizeChoiceOptions(variant.choiceOptions).forEach(
          (group, groupIndex) => {
            const savedGroup = savedChoiceGroups.find(
              (g) => g.name.toLowerCase() === group.name.toLowerCase(),
            );
            const firstSub = savedGroup?.subChoices?.[0];
            if (firstSub) {
              const opt = group.subChoices.find(
                (o) => o.name.toLowerCase() === firstSub.name.toLowerCase(),
              );
              if (opt) {
                variantChoiceMap[groupIndex] = [opt.name];
                if (firstSub.subOption) {
                  variantSubMap[groupIndex] = { [opt.name]: firstSub.subOption };
                }
              }
            }
          },
        );
        if (Object.keys(variantChoiceMap).length > 0) {
          nextVariantChoices[variantKey] = variantChoiceMap;
        }
        if (Object.keys(variantSubMap).length > 0) {
          nextVariantSubOptions[variantKey] = variantSubMap;
        }

        const variantDressingMap = {};
        normalizeDressingOptions(variant.dressingOptions).forEach(
          (group, groupIndex) => {
            const savedGroup = savedDressingGroups.find(
              (g) => g.name.toLowerCase() === group.name.toLowerCase(),
            );
            if (!savedGroup) return;
            const groupOptMap = {};
            group.options.forEach((opt, optIndex) => {
              const savedOpt = savedGroup.options.find(
                (o) => o.name.toLowerCase() === opt.name.toLowerCase(),
              );
              if (!savedOpt) return;
              const allowByLower = new Map(
                opt.subOptions.map((s) => [s.toLowerCase(), s]),
              );
              const matched = (savedOpt.subOptions || [])
                .map((s) => allowByLower.get(String(s).toLowerCase()))
                .filter(Boolean);
              if (matched.length > 0) {
                groupOptMap[optIndex] = matched;
              } else {
                const defaultSub = opt.subOptions.find((s) =>
                  isHiddenKotDressingSubOption(s),
                );
                if (defaultSub) {
                  groupOptMap[optIndex] = [defaultSub];
                }
              }
            });
            if (Object.keys(groupOptMap).length > 0) {
              variantDressingMap[groupIndex] = groupOptMap;
            }
          },
        );
        if (Object.keys(variantDressingMap).length > 0) {
          nextVariantDressings[variantKey] = variantDressingMap;
        }
      }
    }
    setVariantQtyBySize(nextVariantQty);
    setSelectedVariantChoices(nextVariantChoices);
    setSelectedVariantSubOptions(nextVariantSubOptions);
    setSelectedVariantDressings(nextVariantDressings);

    const nextProductDressings = {};
    normalizeDressingOptions(catalogEntry.dressingOptions).forEach(
      (group, groupIndex) => {
        const savedGroup = savedDressingGroups.find(
          (g) => g.name.toLowerCase() === group.name.toLowerCase(),
        );
        if (!savedGroup) return;
        const groupOptMap = {};
        group.options.forEach((opt, optIndex) => {
          const savedOpt = savedGroup.options.find(
            (o) => o.name.toLowerCase() === opt.name.toLowerCase(),
          );
          if (savedOpt) {
            const matched = (savedOpt.subOptions || []).filter((s) =>
              opt.subOptions.some((a) => a.toLowerCase() === s.toLowerCase()),
            );
            if (matched.length > 0) {
              groupOptMap[optIndex] = matched;
            } else {
              const defaultSub = opt.subOptions.find((s) =>
                isHiddenKotDressingSubOption(s),
              );
              if (defaultSub) {
                groupOptMap[optIndex] = [defaultSub];
              }
            }
          }
        });
        if (Object.keys(groupOptMap).length > 0) {
          nextProductDressings[groupIndex] = groupOptMap;
        }
      },
    );
    setSelectedProductDressings(nextProductDressings);
    setIsOptionsModalOpen(true);
  };

  const openCustomExtraModal = (item) => {
    setCustomExtraModal({
      cartId: item.cartId || item.id,
      name: item.name || "item",
    });
    setCustomExtraName("");
    setCustomExtraPrice("");
    setCustomExtraQty("1");
  };

  const closeCustomExtraModal = () => {
    setCustomExtraModal(null);
    setCustomExtraName("");
    setCustomExtraPrice("");
    setCustomExtraQty("1");
  };

  const submitCustomExtraModal = () => {
    if (!customExtraModal) return;
    const rawName = String(customExtraName || "").trim();
    const rawPrice = customExtraPrice;
    const priceEmpty =
      rawPrice === "" || rawPrice === null || rawPrice === undefined;
    if (!rawName) {
      toast.error("Custom item name is required");
      return;
    }
    if (rawName.length > 80) {
      toast.error("Custom item name is too long (max 80 characters)");
      return;
    }
    if (priceEmpty) {
      toast.error("Custom item price is required");
      return;
    }
    const priceNum = Number(rawPrice);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      toast.error("Enter a valid price");
      return;
    }
    const qtyNum = Math.floor(Number(customExtraQty));
    if (!Number.isFinite(qtyNum) || qtyNum < 1 || qtyNum > 99) {
      toast.error("Enter a quantity between 1 and 99");
      return;
    }
    addCustomExtraToCartItem(customExtraModal.cartId, {
      name: rawName,
      price: priceNum,
      qty: qtyNum,
    });
    closeCustomExtraModal();
    toast.success(
      qtyNum > 1 ? `Added ${rawName} ×${qtyNum}` : `Added ${rawName}`,
    );
  };

  const toggleOfferOption = (setter, item) => {
    setter((prev) =>
      prev.includes(item)
        ? prev.filter((value) => value !== item)
        : [...prev, item],
    );
  };

  /** Choices / drinks are single-select (radio). Always store 0–1 values. */
  const selectOfferSingleOption = (setter, item) => {
    setter([item]);
  };

  const toggleProductSubChoice = (groupIndex, value) => {
    setSelectedProductChoices((prev) => {
      const current = prev[groupIndex] || [];
      const isRemoving = current.includes(value);
      const next = isRemoving
        ? current.filter((item) => item !== value)
        : [...current, value];
      if (isRemoving) {
        setSelectedProductSubOptions((subPrev) => {
          const groupMap = { ...(subPrev[groupIndex] || {}) };
          delete groupMap[value];
          return { ...subPrev, [groupIndex]: groupMap };
        });
      }
      return { ...prev, [groupIndex]: next };
    });
  };

  const selectProductSubOption = (groupIndex, optName, subOption) => {
    setSelectedProductSubOptions((prev) => {
      const groupMap = prev[groupIndex] || {};
      const nextVal = groupMap[optName] === subOption ? "" : subOption;
      const nextGroupMap = { ...groupMap };
      if (!nextVal) delete nextGroupMap[optName];
      else nextGroupMap[optName] = nextVal;
      return { ...prev, [groupIndex]: nextGroupMap };
    });
    setSelectedProductChoices((prev) => {
      const current = prev[groupIndex] || [];
      if (current.includes(optName)) return prev;
      return { ...prev, [groupIndex]: [...current, optName] };
    });
  };

  /** Per-variant choice groups are single-select (radio). */
  const selectVariantSubChoice = (variantKey, groupIndex, value) => {
    const maxV = Number(selectedProduct?.maxVariants) || 0;
    const isVariantSelected = (Number(variantQtyBySize[variantKey]) || 0) > 0;
    if (
      hideOptionQty &&
      maxV > 1 &&
      !isVariantSelected &&
      Object.values(variantQtyBySize).filter((v) => v > 0).length >= maxV
    ) {
      toast.error(`You can select up to ${maxV} variants.`);
      return;
    }

    setSelectedVariantChoices((prev) => {
      const groupMap = prev[variantKey] || {};
      return {
        ...prev,
        [variantKey]: { ...groupMap, [groupIndex]: [value] },
      };
    });
    // Selecting a priced choice should select the variant (respecting maxVariants)
    if (!isVariantSelected) {
      setVariantQty(variantKey, 1);
    }
  };

  const selectVariantSubOption = (variantKey, groupIndex, optName, subOption) => {
    setSelectedVariantSubOptions((prev) => {
      const varMap = prev[variantKey] || {};
      const groupMap = varMap[groupIndex] || {};
      const nextVal = groupMap[optName] === subOption ? "" : subOption;
      const nextGroupMap = { ...groupMap };
      if (!nextVal) delete nextGroupMap[optName];
      else nextGroupMap[optName] = nextVal;
      return {
        ...prev,
        [variantKey]: { ...varMap, [groupIndex]: nextGroupMap },
      };
    });
    selectVariantSubChoice(variantKey, groupIndex, optName);
  };

  const toggleProductDressingSubOption = (
    groupIndex,
    optIndex,
    subOption,
    maxSelect = 0,
  ) => {
    const groupMap = selectedProductDressings[groupIndex] || {};
    const currentList = Array.isArray(groupMap[optIndex])
      ? groupMap[optIndex]
      : [];
    const exists = currentList.includes(subOption);

    if (!exists && maxSelect > 0) {
      const totalSelected = Object.values(groupMap).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0,
      );
      if (totalSelected >= maxSelect) {
        toast.error(`You can select up to ${maxSelect} option(s).`);
        return;
      }
    }

    setSelectedProductDressings((prev) => {
      const prevGroup = prev[groupIndex] || {};
      const prevList = Array.isArray(prevGroup[optIndex])
        ? prevGroup[optIndex]
        : [];
      const nextList = prevList.includes(subOption)
        ? prevList.filter((s) => s !== subOption)
        : [...prevList, subOption];
      const nextGroup = { ...prevGroup };
      if (nextList.length > 0) nextGroup[optIndex] = nextList;
      else delete nextGroup[optIndex];
      return {
        ...prev,
        [groupIndex]: nextGroup,
      };
    });
  };

  const toggleVariantDressingSubOption = (
    variantKey,
    groupIndex,
    optIndex,
    subOption,
    maxSelect = 0,
  ) => {
    const varMap = selectedVariantDressings[variantKey] || {};
    const groupMap = varMap[groupIndex] || {};
    const currentList = Array.isArray(groupMap[optIndex])
      ? groupMap[optIndex]
      : [];
    const exists = currentList.includes(subOption);

    if (!exists && maxSelect > 0) {
      const totalSelected = Object.values(groupMap).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0,
      );
      if (totalSelected >= maxSelect) {
        toast.error(`You can select up to ${maxSelect} option(s).`);
        return;
      }
    }

    if (!exists) {
      const maxV = Number(selectedProduct?.maxVariants) || 0;
      const isVariantSelected = (Number(variantQtyBySize[variantKey]) || 0) > 0;
      if (
        hideOptionQty &&
        maxV > 1 &&
        !isVariantSelected &&
        Object.values(variantQtyBySize).filter((v) => v > 0).length >= maxV
      ) {
        toast.error(`You can select up to ${maxV} variants.`);
        return;
      }
    }

    setSelectedVariantDressings((prev) => {
      const prevVar = prev[variantKey] || {};
      const prevGroup = prevVar[groupIndex] || {};
      const prevList = Array.isArray(prevGroup[optIndex])
        ? prevGroup[optIndex]
        : [];
      const nextList = prevList.includes(subOption)
        ? prevList.filter((s) => s !== subOption)
        : [...prevList, subOption];
      const nextGroup = { ...prevGroup };
      if (nextList.length > 0) nextGroup[optIndex] = nextList;
      else delete nextGroup[optIndex];
      return {
        ...prev,
        [variantKey]: { ...prevVar, [groupIndex]: nextGroup },
      };
    });

    if (!exists && (Number(variantQtyBySize[variantKey]) || 0) <= 0) {
      // Respect maxVariants (for max 1, cleanly switches to this variant)
      setVariantQty(variantKey, 1);
    }
  };

  const toggleCustomDataChoice = (groupIndex, value) => {
    setSelectedCustomData((prev) => {
      const current = prev[groupIndex] || "";
      return {
        ...prev,
        [groupIndex]: current === value ? "" : value,
      };
    });
  };

  const setVariantQty = (variantKey, qty) => {
    const next = Math.max(0, Math.floor(Number(qty) || 0));
    const maxV = Number(selectedProduct?.maxVariants) || 0;

    if (next <= 0) {
      setSelectedVariantDressings((prev) => {
        if (!(variantKey in prev)) return prev;
        const copy = { ...prev };
        delete copy[variantKey];
        return copy;
      });
      setSelectedVariantChoices((prev) => {
        if (!(variantKey in prev)) return prev;
        const copy = { ...prev };
        delete copy[variantKey];
        return copy;
      });
      setSelectedVariantSubOptions((prev) => {
        if (!(variantKey in prev)) return prev;
        const copy = { ...prev };
        delete copy[variantKey];
        return copy;
      });
    } else if (hideOptionQty && maxV === 1) {
      // Clear stale dressing/choice selections from any previously selected variant
      setSelectedVariantDressings((prev) =>
        variantKey in prev ? { [variantKey]: prev[variantKey] } : {},
      );
      setSelectedVariantChoices((prev) =>
        variantKey in prev ? { [variantKey]: prev[variantKey] } : {},
      );
      setSelectedVariantSubOptions((prev) =>
        variantKey in prev ? { [variantKey]: prev[variantKey] } : {},
      );
    }

    setVariantQtyBySize((prev) => {
      const copy = { ...prev };
      if (next <= 0) {
        delete copy[variantKey];
        return copy;
      }
      if (hideOptionQty && maxV === 1) {
        return { [variantKey]: 1 };
      }
      if (
        hideOptionQty &&
        maxV > 1 &&
        !copy[variantKey] &&
        Object.values(copy).filter((v) => v > 0).length >= maxV
      ) {
        toast.error(`You can select up to ${maxV} variants.`);
        return prev;
      }
      copy[variantKey] = hideOptionQty ? 1 : next;
      return copy;
    });
  };

  const toggleHideQtyVariant = (variantKey) => {
    const current = Number(variantQtyBySize[variantKey]) || 0;
    if (current > 0) {
      setVariantQty(variantKey, 0);
    } else {
      setVariantQty(variantKey, 1);
    }
  };

  const toggleHideQtyAddon = (addon) => {
    const addonKey = getAddonKey(addon);
    const current = Number(addonQtyById[addonKey]?.qty) || 0;
    setAddonQty(addon, current > 0 ? 0 : 1);
  };

  const setAddonQty = (addon, qty) => {
    const next = Math.max(0, Math.floor(Number(qty) || 0));
    const addonKey = getAddonKey(addon);
    setAddonQtyById((prev) => {
      const copy = { ...prev };
      if (next <= 0) {
        delete copy[addonKey];
        return copy;
      }

      const prevEntry = copy[addonKey] || {
        addon,
        qty: 0,
        choicesByGroup: {},
      };
      const nested = normalizeChoiceOptions(addon?.choiceOptions);
      let choicesByGroup = prevEntry.choicesByGroup || {};

      if (nested.length > 0) {
        // Clamp each nested group so totals never exceed the new addon qty
        const clamped = {};
        for (let groupIndex = 0; groupIndex < nested.length; groupIndex += 1) {
          const map = normalizeAddonChoiceQtyMap(choicesByGroup[groupIndex]);
          let remaining = next;
          const nextMap = {};
          for (const [sub, count] of Object.entries(map)) {
            if (remaining <= 0) break;
            const take = Math.min(count, remaining);
            if (take > 0) {
              nextMap[sub] = take;
              remaining -= take;
            }
          }
          clamped[groupIndex] = nextMap;
        }
        choicesByGroup = clamped;
      }

      copy[addonKey] = {
        qty: next,
        addon,
        choicesByGroup,
      };
      return copy;
    });
  };

  const setAddonSubChoiceQty = (addonKey, addon, groupIndex, subChoice, nextQty) => {
    setAddonQtyById((prev) => {
      const entry = prev[addonKey] || { addon, qty: 0, choicesByGroup: {} };
      const addonQty = Number(entry.qty) || 0;
      if (addonQty <= 0) return prev;

      const groupMap = normalizeAddonChoiceQtyMap(
        entry.choicesByGroup?.[groupIndex],
      );
      const current = Number(groupMap[subChoice]) || 0;
      const others = sumAddonChoiceQtyMap(groupMap) - current;
      const capped = Math.max(
        0,
        Math.min(
          Math.floor(Number(nextQty) || 0),
          Math.max(0, addonQty - others),
        ),
      );

      const nextMap = { ...groupMap };
      if (capped <= 0) delete nextMap[subChoice];
      else nextMap[subChoice] = capped;

      return {
        ...prev,
        [addonKey]: {
          ...entry,
          addon,
          choicesByGroup: {
            ...(entry.choicesByGroup || {}),
            [groupIndex]: nextMap,
          },
        },
      };
    });
  };

  const productNeedsOptions = (product) => {
    const hasVariants = product.variants && product.variants.length > 0;
    const hasAddons = product.addons && product.addons.length > 0;
    const hasStyles =
      product.preparationStyles &&
      product.preparationStyles.filter(Boolean).length > 0;
    return (
      hasVariants ||
      hasAddons ||
      hasStyles ||
      productHasChoiceOptions(product) ||
      productHasDressingOptions(product) ||
      productHasCustomData(product)
    );
  };

  const resolveLineSeatNumber = () =>
    hasTableSession ? normalizeCartSeatNumber(activeSeatNumber) : null;

  const toggleModifiedRequest = (itemKey) => {
    setExpandedModifiedRequestKeys((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
  };

  const toggleCartItemActions = (itemKey) => {
    setExpandedCartActionsKeys((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
  };

  const renderGroupedCartCard = (group) => {
    const groupItems = group.items || [];
    const mainItems = groupItems.filter((it) => !isStandaloneExtraLine(it));
    const extraItems = groupItems.filter((it) => isStandaloneExtraLine(it));
    const primaryItem = mainItems[0] || groupItems[0];
    const catalogEntry = findCatalogEntryForCartItem(primaryItem);
    const displayName =
      mainItems[0]?.name || catalogEntry?.name || primaryItem?.name || "Item";
    const displayCode =
      mainItems[0]?.productCode || primaryItem?.productCode || "";
    const groupKey = group.key;
    const isModifiedRequestOpen = expandedModifiedRequestKeys.has(groupKey);
    const isActionsOpen = expandedCartActionsKeys.has(groupKey);

    const groupTotal = groupItems.reduce(
      (sum, it) => sum + getItemLineTotal(it),
      0,
    );
    const groupOriginalTotal = groupItems.reduce((sum, it) => {
      const qty = Math.max(1, Number(it.qty) || 1);
      const base =
        it.originalPrice != null &&
          Number(it.originalPrice) > Number(it.price || 0)
          ? Number(it.originalPrice) * qty
          : Number(it.price || 0) * qty;
      const choiceAbs =
        (choiceSelectionsUnitTotal(it) + dressingSelectionsUnitTotal(it)) *
        qty +
        addonChoiceSelectionsLineTotal(it);
      return sum + base + choiceAbs;
    }, 0);
    const hasDiscount = groupItems.some(
      (it) =>
        it.originalPrice != null &&
        Number(it.originalPrice) > Number(it.price || 0),
    );
    const groupChoiceTotal = groupItems.reduce((sum, it) => {
      const qty = Math.max(0, Number(it.qty) || 0);
      return (
        sum +
        (choiceSelectionsUnitTotal(it) + dressingSelectionsUnitTotal(it)) *
        qty +
        addonChoiceSelectionsLineTotal(it)
      );
    }, 0);
    const groupDayDiscount = groupItems.find((it) => it.dayDiscount?.dayOfWeek)
      ?.dayDiscount;
    const totalLineQty = groupItems.reduce(
      (sum, it) => sum + (Number(it.qty) || 0),
      0,
    );

    const renderSelectionsForLine = (it) => {
      const customDataGroups = normalizeCustomDataSelections(
        it.customDataSelections,
      );
      const choiceGroups = normalizeChoiceSelections(it.choiceSelections);
      const addonChoiceGroups = normalizeChoiceSelections(
        it.addonChoiceSelections,
      );
      const dressingGroups = normalizeDressingSelections(it.dressingSelections);
      const customExtrasList = normalizeCustomExtras(it.customExtras);
      const noteWithout = String(it.noteWithout || "").trim();
      const noteAdd = String(it.noteAdd || "").trim();

      if (
        customDataGroups.length === 0 &&
        choiceGroups.length === 0 &&
        addonChoiceGroups.length === 0 &&
        dressingGroups.length === 0 &&
        customExtrasList.length === 0 &&
        !noteWithout &&
        !noteAdd
      ) {
        return null;
      }

      return (
        <div className="mt-1.5 pl-2.5 border-l-2 border-primary/35 space-y-1">
          {customDataGroups.map((grp) => (
            <div key={`g-custom-${grp.name}`} className="space-y-0.5">
              <p className="text-[10px] font-bold text-foreground uppercase tracking-wide">
                {grp.name}
              </p>
              <div className="flex flex-wrap gap-1">
                {grp.subChoices.map((choice) => (
                  <span
                    key={`${grp.name}-${choice}`}
                    className="inline-flex items-center rounded-full border border-violet-100 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800"
                  >
                    {choice}
                  </span>
                ))}
              </div>
            </div>
          ))}

          {choiceGroups.map((grp) => (
            <div key={`g-choice-${grp.name}`} className="space-y-1">
              <p className="text-[11px] font-bold text-foreground uppercase tracking-wide">
                {grp.name}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {grp.subChoices.map((choice) => (
                  <span
                    key={`${grp.name}-${choice.name}-${choice.subOption || ""}`}
                    className="inline-flex items-center rounded-full border border-border bg-primary-soft px-2.5 py-1 text-[12px] font-bold text-foreground"
                  >
                    {formatChoiceChipLabel(choice)}
                    {choice.subOption ? ` (${choice.subOption})` : ""}
                  </span>
                ))}
              </div>
            </div>
          ))}

          {addonChoiceGroups.map((grp) => (
            <div key={`g-addon-${grp.name}`} className="space-y-0.5">
              <p className="text-[10px] font-bold text-foreground uppercase tracking-wide">
                {grp.name}
              </p>
              <div className="flex flex-wrap gap-1">
                {grp.subChoices.map((choice) => (
                  <span
                    key={`addon-${grp.name}-${choice.name}`}
                    className="inline-flex items-center rounded-full border border-blue-100 bg-secondary-soft px-2 py-0.5 text-[10px] font-semibold text-blue-800"
                  >
                    {formatChoiceChipLabel(choice)}
                  </span>
                ))}
              </div>
            </div>
          ))}

          {dressingGroups.map((grp) => (
            <div key={`g-dressing-${grp.name}`} className="space-y-0.5">
              {grp.options.map((opt) => {
                const visibleSubs = (opt.subOptions || []).filter(
                  (sub) => !isHiddenKotDressingSubOption(sub),
                );
                return (
                  <div key={`dressing-${grp.name}-${opt.name}`}>
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-foreground uppercase tracking-wide">
                      <span>
                        {visibleSubs.length > 0
                          ? `${opt.name} (${visibleSubs.join(", ")})`
                          : opt.name}
                      </span>
                      {Number(opt.price) > 0 ? (
                        <span className="text-emerald-700 font-bold">
                          +${Number(opt.price).toFixed(2)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          {customExtrasList.map((extra, extraIdx) => {
            const extraLine =
              Math.round(Number(extra.price) * Number(extra.qty) * 100) / 100;
            return (
              <div
                key={`g-extra-${extra.name}-${extraIdx}`}
                className="flex items-center justify-between gap-2"
              >
                <p className="text-[11px] font-semibold text-foreground">
                  + {extra.name}
                  {extra.qty > 1 ? ` ×${extra.qty}` : ""}{" "}
                  <span className="text-foreground">
                    (+${extraLine.toFixed(2)})
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() =>
                    removeCustomExtraFromCartItem(it.cartId || it.id, extraIdx)
                  }
                  className="text-[10px] font-bold text-foreground hover:text-red-500"
                  aria-label={`Remove ${extra.name}`}
                >
                  Remove
                </button>
              </div>
            );
          })}

          {(noteWithout || noteAdd) && (
            <div className="text-[10px] font-semibold text-muted-foreground space-y-0.5 pt-0.5">
              {noteWithout ? <p>Without: {noteWithout}</p> : null}
              {noteAdd ? <p>Add: {noteAdd}</p> : null}
            </div>
          )}
        </div>
      );
    };

    return (
      <div
        key={groupKey}
        className="bg-surface rounded-lg p-3 border border-border shadow-sm"
      >
        {/* Header */}
        <div className="flex justify-between items-start gap-2 pb-2 border-b border-border">
          <div className="min-w-0">
            <h4 className="font-bold text-foreground text-sm leading-tight">
              {displayCode ? (
                <span className="text-foreground mr-1.5">{displayCode}</span>
              ) : null}
              {displayName}
            </h4>
          </div>
          <div className="shrink-0 text-right">
            <span className="font-bold text-sm text-foreground tabular-nums">
              ${groupTotal.toFixed(2)}
            </span>
            {hasDiscount ? (
              <span className="block text-[11px] font-semibold text-muted-foreground line-through tabular-nums">
                ${groupOriginalTotal.toFixed(2)}
              </span>
            ) : null}
            {groupDayDiscount?.dayOfWeek ? (
              <span className="block text-[10px] font-extrabold text-emerald-700">
                {groupDayDiscount.dayOfWeek} (
                {formatDayDiscountShort(groupDayDiscount)})
              </span>
            ) : null}
            {groupChoiceTotal > 0 ? (
              <span className="block text-[10px] font-semibold text-foreground tabular-nums">
                incl. choices +${groupChoiceTotal.toFixed(2)}
              </span>
            ) : null}
          </div>
        </div>

        {/* Variant / Size rows (with linked addons rendered inside each sub-section) */}
        {(() => {
          const extrasBySection = new Map();
          const unlinkedExtras = [];
          const mainSectionIds = new Set(
            mainItems.map((m) => m.groupSectionId).filter(Boolean),
          );
          for (const ex of extraItems) {
            const secId = ex.groupSectionId;
            if (secId && mainSectionIds.has(secId)) {
              if (!extrasBySection.has(secId)) extrasBySection.set(secId, []);
              extrasBySection.get(secId).push(ex);
            } else {
              unlinkedExtras.push(ex);
            }
          }

          return (
            <>
              {mainItems.length > 0 && (
                <div className="mt-2 space-y-2">
                  {mainItems.map((it, mIdx) => {
                    const rowKey = it.cartId || `${it.id}-main-${mIdx}`;
                    const linkedExtras = it.groupSectionId
                      ? extrasBySection.get(it.groupSectionId) || []
                      : [];
                    const linkedExtrasTotal = linkedExtras.reduce(
                      (sum, ex) => sum + getItemLineTotal(ex),
                      0,
                    );
                    const rowTotal = getItemLineTotal(it) + linkedExtrasTotal;
                    const visibleModifier = getVisibleCartModifier(it);
                    const label =
                      visibleModifier ||
                      (it.size && it.size !== "Standard"
                        ? `Size: ${it.size}`
                        : "Standard");
                    return (
                      <div
                        key={rowKey}
                        className="rounded-md bg-surface-muted border border-border px-2.5 py-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[12px] font-semibold text-foreground leading-snug min-w-0">
                            {label}
                            {Number(it.qty) > 1 ? (
                              <span className="ml-1.5 text-[11px] font-bold text-foreground">
                                ×{it.qty}
                              </span>
                            ) : null}
                          </p>
                          <span className="shrink-0 text-[11px] font-bold text-foreground tabular-nums">
                            ${rowTotal.toFixed(2)}
                          </span>
                        </div>
                        {renderSelectionsForLine(it)}
                        {linkedExtras.length > 0 && (
                          <div className="mt-1.5 space-y-1 border-t border-dashed border-border pt-1.5">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                              Addons
                            </p>
                            {linkedExtras.map((ex, exIdx) => {
                              const exTotal = getItemLineTotal(ex);
                              return (
                                <div
                                  key={ex.cartId || `${rowKey}-ex-${exIdx}`}
                                  className="flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <span className="min-w-0 truncate font-semibold text-foreground">
                                    + {ex.name}
                                    {Number(ex.qty) > 1 ? ` ×${ex.qty}` : ""}{" "}
                                    <span className="text-muted-foreground tabular-nums">
                                      (+${exTotal.toFixed(2)})
                                    </span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      removeFromCart(ex.cartId || ex.id)
                                    }
                                    className="shrink-0 text-[10px] p-2 font-bold text-muted-foreground hover:text-destructive"
                                    title={`Remove ${ex.name}`}
                                    aria-label={`Remove ${ex.name}`}
                                  >
                                    Remove
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {isActionsOpen && (
                          <div className="mt-2 flex items-center justify-end gap-2">
                            {canEditCartItem(it) && (
                              <button
                                type="button"
                                onClick={() => handleEditCartItem(it)}
                                className="inline-flex items-center justify-center h-8 w-8 rounded-md bg-yellow-100 text-yellow-800 hover:bg-yellow-200 border border-yellow-200"
                                title="Edit this option"
                                aria-label={`Edit ${it.name} ${it.size || ""}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (linkedExtras.length > 0) {
                                  const ids = [
                                    it.cartId || it.id,
                                    ...linkedExtras.map((ex) => ex.cartId || ex.id),
                                  ];
                                  ids.forEach((id) => removeFromCart(id));
                                } else {
                                  removeFromCart(it.cartId || it.id);
                                }
                              }}
                              className="inline-flex items-center justify-center h-8 w-8 rounded-md bg-destructive-soft text-destructive hover:bg-destructive-soft border border-destructive/35"
                              title="Remove this option"
                              aria-label={`Remove ${it.name} ${it.size || ""}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            <div className="flex items-center gap-1.5 bg-surface border border-border rounded-md px-1 py-0.5">
                              <button
                                type="button"
                                onClick={() => updateQty(it.cartId || it.id, -1)}
                                className="w-7 h-7 rounded flex items-center justify-center text-foreground hover:bg-surface-muted"
                                aria-label={`Decrease ${it.name} ${it.size || ""}`}
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="font-bold text-xs w-5 text-center text-foreground tabular-nums">
                                {it.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQty(it.cartId || it.id, 1)}
                                className="w-7 h-7 rounded flex items-center justify-center text-foreground hover:bg-surface-muted"
                                aria-label={`Increase ${it.name} ${it.size || ""}`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Unlinked Addons / Extras rows (legacy or Hide Qty OFF) */}
              {unlinkedExtras.length > 0 && (
                <div className="mt-2 pt-2 border-t border-dashed border-border space-y-1.5">
                  {unlinkedExtras.map((it, eIdx) => {
                    const rowKey = it.cartId || `${it.id}-extra-${eIdx}`;
                    const rowTotal = getItemLineTotal(it);
                    const extraModifier = getVisibleCartModifier(it);
                    return (
                      <div
                        key={rowKey}
                        className="rounded-md bg-primary-soft border border-primary/20 px-2.5 py-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-1.5">
                            <span className="text-[12px] font-bold text-foreground truncate">
                              + {it.name}
                            </span>
                            {Number(it.qty) > 1 ? (
                              <span className="text-[11px] font-bold text-foreground shrink-0">
                                ×{it.qty}
                              </span>
                            ) : null}
                            <span className="text-[11px] font-semibold text-muted-foreground tabular-nums shrink-0">
                              (${rowTotal.toFixed(2)})
                            </span>
                          </div>
                          {isActionsOpen && (
                            <div className="flex items-center gap-2 shrink-0">
                              {canEditCartItem(it) && (
                                <button
                                  type="button"
                                  onClick={() => handleEditCartItem(it)}
                                  className="inline-flex items-center justify-center h-8 w-8 rounded-md bg-yellow-100 text-yellow-800 hover:bg-yellow-200 border border-yellow-200"
                                  title={`Edit ${it.name}`}
                                  aria-label={`Edit ${it.name}`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => removeFromCart(it.cartId || it.id)}
                                className="inline-flex items-center justify-center h-8 w-8 rounded-md bg-destructive-soft text-destructive hover:bg-destructive-soft border border-destructive/35"
                                title={`Remove ${it.name}`}
                                aria-label={`Remove ${it.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                              <div className="flex items-center gap-1.5 bg-surface border border-border rounded-md px-1 py-0.5">
                                <button
                                  type="button"
                                  onClick={() => updateQty(it.cartId || it.id, -1)}
                                  className="w-7 h-7 rounded flex items-center justify-center text-foreground hover:bg-surface-muted"
                                  aria-label={`Decrease ${it.name}`}
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="font-bold text-xs w-5 text-center text-foreground tabular-nums">
                                  {it.qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateQty(it.cartId || it.id, 1)}
                                  className="w-7 h-7 rounded flex items-center justify-center text-foreground hover:bg-surface-muted"
                                  aria-label={`Increase ${it.name}`}
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                        {extraModifier ? (
                          <p className="mt-0.5 text-[10px] font-semibold text-muted-foreground pl-3">
                            {extraModifier}
                          </p>
                        ) : null}
                        {renderSelectionsForLine(it)}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}

        {/* Group Modified Request & Custom item */}
        {isActionsOpen && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => toggleModifiedRequest(groupKey)}
              className="inline-flex items-center border border-secondary bg-surface-muted px-2 py-1 rounded-md gap-1 text-[12px] font-bold uppercase tracking-wider text-foreground hover:text-foreground"
              aria-expanded={isModifiedRequestOpen}
              aria-controls={`pos-cart-modified-${groupKey}`}
            >
              Modified request
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded border ${isModifiedRequestOpen
                  ? "border-primary/35 bg-primary-soft text-primary"
                  : "border-border bg-surface text-muted-foreground"
                  }`}
              >
                {isModifiedRequestOpen ? (
                  <Minus className="w-3 h-3" />
                ) : (
                  <Plus className="w-3 h-3" />
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => openCustomExtraModal(primaryItem)}
              className="inline-flex items-center gap-1 rounded-md border border-primary bg-primary px-3 py-1 text-[12px] font-bold text-white"
            >
              <Plus className="w-3 h-3" />
              Custom item
            </button>
          </div>
          {isModifiedRequestOpen ? (
            <div id={`pos-cart-modified-${groupKey}`} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <label
                  htmlFor={`pos-cart-note-without-${groupKey}`}
                  className="w-14 shrink-0 text-[12px] font-bold text-foreground"
                >
                  Without
                </label>
                <input
                  id={`pos-cart-note-without-${groupKey}`}
                  type="text"
                  value={primaryItem.noteWithout || ""}
                  onChange={(e) =>
                    updateCartItemModifiedRequest(
                      primaryItem.cartId || primaryItem.id,
                      {
                        noteWithout: e.target.value,
                        noteAdd: primaryItem.noteAdd || "",
                      },
                    )
                  }
                  onBlur={(e) =>
                    updateCartItemModifiedRequest(
                      primaryItem.cartId || primaryItem.id,
                      {
                        noteWithout: String(e.target.value || "").trim(),
                        noteAdd: String(primaryItem.noteAdd || "").trim(),
                      },
                    )
                  }
                  onKeyDown={(e) => e.stopPropagation()}
                  maxLength={80}
                  placeholder="Type Here"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface-muted px-2.5 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary/60"
                />
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor={`pos-cart-note-add-${groupKey}`}
                  className="w-14 shrink-0 text-[12px] font-bold text-foreground"
                >
                  Add
                </label>
                <input
                  id={`pos-cart-note-add-${groupKey}`}
                  type="text"
                  value={primaryItem.noteAdd || ""}
                  onChange={(e) =>
                    updateCartItemModifiedRequest(
                      primaryItem.cartId || primaryItem.id,
                      {
                        noteWithout: primaryItem.noteWithout || "",
                        noteAdd: e.target.value,
                      },
                    )
                  }
                  onBlur={(e) =>
                    updateCartItemModifiedRequest(
                      primaryItem.cartId || primaryItem.id,
                      {
                        noteWithout: String(primaryItem.noteWithout || "").trim(),
                        noteAdd: String(e.target.value || "").trim(),
                      },
                    )
                  }
                  onKeyDown={(e) => e.stopPropagation()}
                  maxLength={80}
                  placeholder="Type Here"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface-muted px-2.5 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary/60"
                />
              </div>
            </div>
          ) : null}
        </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between mt-2 pt-2 border-t border-border">
          <div className="flex items-center gap-1.5">
            {isActionsOpen ? (
              <>
                <button
                  type="button"
                  onClick={() => removeGroupFromCart(groupItems)}
                  className="inline-flex items-center gap-1 px-3 py-1 font-bold text-white text-[12px] bg-destructive rounded-md transition-colors border border-border"
                  title="Delete all options for this item"
                  aria-label={`Remove all ${displayName}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
                {hasTableSession && (
                  <button
                    type="button"
                    onClick={() => handleOpenShiftModal(primaryItem)}
                    className="inline-flex bg-indigo-600 text-white items-center gap-1 px-3 py-1 text-[12px] font-bold rounded-md transition-colors border border-indigo-700 hover:bg-indigo-700"
                    title="Shift item to another seat or table"
                    aria-label={`Shift ${displayName}`}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Shift</span>
                  </button>
                )}
              </>
            ) : (
              <span className="text-[11px] font-bold text-muted-foreground tabular-nums">
                {totalLineQty} {totalLineQty === 1 ? "item" : "items"}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isActionsOpen && (
              <span className="text-[11px] font-bold text-muted-foreground tabular-nums">
                {totalLineQty} {totalLineQty === 1 ? "item" : "items"}
              </span>
            )}
            <button
              type="button"
              onClick={() => toggleCartItemActions(groupKey)}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                isActionsOpen
                  ? "border-primary/40 bg-primary-soft text-primary"
                  : "border-border bg-surface-muted text-foreground hover:bg-surface"
              }`}
              aria-expanded={isActionsOpen}
              aria-label={
                isActionsOpen
                  ? `Hide actions for ${displayName}`
                  : `Show actions for ${displayName}`
              }
              title={isActionsOpen ? "Hide actions" : "Show actions"}
            >
              {isActionsOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Settings2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderCartItemCard = (item, idx) => {
    const visibleModifier = getVisibleCartModifier(item);
    const itemKey = item.cartId || `${item.id}-${idx}`;
    const isModifiedRequestOpen = expandedModifiedRequestKeys.has(itemKey);
    const isActionsOpen = expandedCartActionsKeys.has(itemKey);
    const lineTotal = getItemLineTotal(item);
    const choiceUnit =
      (choiceSelectionsUnitTotal(item) + dressingSelectionsUnitTotal(item)) *
      Math.max(0, Number(item.qty) || 0) +
      addonChoiceSelectionsLineTotal(item);
    return (
      <div
        key={itemKey}
        className="bg-surface rounded-lg p-3 border border-border shadow-sm"
      >
        <div className="flex justify-between items-start">
          <div className="pr-2 min-w-0">
            <h4 className="font-bold text-foreground text-sm leading-tight">
              {isOfferItem(item) ? (
                <span className="text-[10px] font-bold text-violet-700 bg-violet-50 border border-violet-100 rounded px-1 py-0.5 mr-1.5 align-middle">
                  OFFER
                </span>
              ) : item.productCode ? (
                <span className="text-foreground mr-1.5">
                  {item.productCode}
                </span>
              ) : null}
              {item.name}
              {item.size && item.size !== "Standard" ? (
                <span className="text-muted-foreground font-semibold">
                  {" "}
                  ({item.size})
                </span>
              ) : null}
            </h4>
            {visibleModifier ? (
              <p className="text-[11px] font-semibold text-muted-foreground mt-0.5">
                {visibleModifier}
              </p>
            ) : null}
            {!isOfferItem(item) &&
              normalizeCustomDataSelections(item.customDataSelections).length >
              0 ? (
              <div className="mt-1.5 space-y-1.5">
                {normalizeCustomDataSelections(item.customDataSelections).map(
                  (group) => (
                    <div key={`custom-${group.name}`} className="space-y-1">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide">
                        {group.name}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {group.subChoices.map((choice) => (
                          <span
                            key={`${group.name}-${choice}`}
                            className="inline-flex items-center rounded-full border border-violet-100 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-800"
                          >
                            {choice}
                          </span>
                        ))}
                      </div>
                    </div>
                  ),
                )}
              </div>
            ) : null}
            {!isOfferItem(item) &&
              normalizeChoiceSelections(item.choiceSelections).length > 0 ? (
              <div className="mt-1.5 space-y-1.5">
                {normalizeChoiceSelections(item.choiceSelections).map(
                  (group) => (
                    <div key={group.name}>
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide">
                        {group.name}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {group.subChoices.map((choice) => (
                          <span
                            key={`${group.name}-${choice.name}-${choice.subOption || ""}`}
                            className="inline-flex items-center rounded-full border border-border bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-foreground"
                          >
                            {formatChoiceChipLabel(choice)}
                            {choice.subOption ? ` (${choice.subOption})` : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                  ),
                )}
              </div>
            ) : null}
            {!isOfferItem(item) &&
              normalizeChoiceSelections(item.addonChoiceSelections).length > 0 ? (
              <div className="mt-1.5 space-y-1.5">
                {normalizeChoiceSelections(item.addonChoiceSelections).map(
                  (group) => (
                    <div key={`addon-${group.name}`}>
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wide">
                        {group.name}
                      </p>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {group.subChoices.map((choice) => (
                          <span
                            key={`addon-${group.name}-${choice.name}`}
                            className="inline-flex items-center rounded-full border border-blue-100 bg-secondary-soft px-2 py-0.5 text-[10px] font-semibold text-blue-800"
                          >
                            {formatChoiceChipLabel(choice)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ),
                )}
              </div>
            ) : null}
            {!isOfferItem(item) &&
              normalizeDressingSelections(item.dressingSelections).length > 0 ? (
              <div className="mt-1.5 space-y-1.5">
                {normalizeDressingSelections(item.dressingSelections).map(
                  (group) => (
                    <div key={`dressing-${group.name}`}>
                      <div className="mt-1 space-y-1">
                        {group.options.map((opt) => {
                          const visibleSubs = (opt.subOptions || []).filter(
                            (sub) => !isHiddenKotDressingSubOption(sub),
                          );
                          return (
                            <div key={`dressing-${group.name}-${opt.name}`}>
                              <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground uppercase tracking-wide">
                                <span>
                                  {visibleSubs.length > 0
                                    ? `${opt.name} (${visibleSubs.join(", ")})`
                                    : opt.name}
                                </span>
                                {Number(opt.price) > 0 ? (
                                  <span className="text-emerald-700 font-bold">
                                    +${Number(opt.price).toFixed(2)}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ),
                )}
              </div>
            ) : null}
            {!isOfferItem(item) &&
              normalizeCustomExtras(item.customExtras).length > 0 ? (
              <div className="mt-1.5 space-y-1">
                {normalizeCustomExtras(item.customExtras).map(
                  (extra, extraIdx) => {
                    const extraLine =
                      Math.round(
                        Number(extra.price) * Number(extra.qty) * 100,
                      ) / 100;
                    return (
                      <div
                        key={`${extra.name}-${extraIdx}`}
                        className="flex items-center justify-between gap-2"
                      >
                        <p className="text-[11px] font-semibold text-muted-foreground">
                          + {extra.name}
                          {extra.qty > 1 ? ` ×${extra.qty}` : ""}{" "}
                          <span className="text-muted-foreground">
                            (+${extraLine.toFixed(2)})
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            removeCustomExtraFromCartItem(
                              item.cartId || item.id,
                              extraIdx,
                            )
                          }
                          className="text-[10px] font-bold text-muted-foreground hover:text-red-500"
                          aria-label={`Remove ${extra.name}`}
                        >
                          Remove
                        </button>
                      </div>
                    );
                  },
                )}
              </div>
            ) : null}
          </div>
          <div className="shrink-0 text-right">
            <span className="font-bold text-sm text-foreground">
              ${lineTotal.toFixed(2)}
            </span>
            {item.originalPrice != null && Number(item.originalPrice) > Number(item.price || 0) ? (
              <span className="block text-[11px] font-semibold text-muted-foreground line-through">
                ${(Number(item.originalPrice) * Math.max(1, Number(item.qty || 1)) + choiceUnit).toFixed(2)}
              </span>
            ) : null}
            {item.dayDiscount?.dayOfWeek ? (
              <span className="block text-[10px] font-extrabold text-emerald-700">
                {item.dayDiscount.dayOfWeek} ({formatDayDiscountShort(item.dayDiscount)})
              </span>
            ) : null}
            {choiceUnit > 0 ? (
              <span className="block text-[10px] font-semibold text-muted-foreground">
                incl. choices +${choiceUnit.toFixed(2)}
              </span>
            ) : null}
          </div>
        </div>
        <div className="mt-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => toggleCartItemActions(itemKey)}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                isActionsOpen
                  ? "border-primary/40 bg-primary-soft text-primary"
                  : "border-border bg-surface-muted text-foreground hover:bg-surface"
              }`}
              aria-expanded={isActionsOpen}
              aria-controls={`pos-cart-actions-${itemKey}`}
              aria-label={
                isActionsOpen
                  ? `Hide actions for ${item.name}`
                  : `Show actions for ${item.name}`
              }
              title={isActionsOpen ? "Hide actions" : "Show actions"}
            >
              {isActionsOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Settings2 className="w-4 h-4" />
              )}
            </button>
          </div>
          {isActionsOpen ? (
            <div id={`pos-cart-actions-${itemKey}`} className="mt-2 space-y-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => toggleModifiedRequest(itemKey)}
                    className="inline-flex items-center border border-secondary bg-surface-muted px-2 py-1 rounded-md gap-1 text-[12px] font-bold uppercase tracking-wider text-foreground hover:text-foreground"
                    aria-expanded={isModifiedRequestOpen}
                    aria-controls={`pos-cart-modified-${itemKey}`}
                  >
                    Modified request
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded border ${isModifiedRequestOpen
                        ? "border-primary/35 bg-primary-soft text-primary"
                        : "border-border bg-surface text-muted-foreground"
                        }`}
                    >
                      {isModifiedRequestOpen ? (
                        <Minus className="w-3 h-3" />
                      ) : (
                        <Plus className="w-3 h-3" />
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openCustomExtraModal(item)}
                    className="inline-flex items-center gap-1 rounded-md border border-primary bg-primary px-3 py-1 text-[12px] font-bold text-white"
                  >
                    <Plus className="w-3 h-3" />
                    Custom item
                  </button>
                </div>
                {isModifiedRequestOpen ? (
                  <div id={`pos-cart-modified-${itemKey}`} className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={`pos-cart-note-without-${itemKey}`}
                        className="w-14 shrink-0 text-[12px] font-bold text-foreground"
                      >
                        Without
                      </label>
                      <input
                        id={`pos-cart-note-without-${itemKey}`}
                        type="text"
                        value={item.noteWithout || ""}
                        onChange={(e) =>
                          updateCartItemModifiedRequest(item.cartId || item.id, {
                            noteWithout: e.target.value,
                            noteAdd: item.noteAdd || "",
                          })
                        }
                        onBlur={(e) =>
                          updateCartItemModifiedRequest(item.cartId || item.id, {
                            noteWithout: String(e.target.value || "").trim(),
                            noteAdd: String(item.noteAdd || "").trim(),
                          })
                        }
                        onKeyDown={(e) => e.stopPropagation()}
                        maxLength={80}
                        placeholder="Type Here"
                        className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface-muted px-2.5 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary/60"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={`pos-cart-note-add-${itemKey}`}
                        className="w-14 shrink-0 text-[12px] font-bold text-foreground"
                      >
                        Add
                      </label>
                      <input
                        id={`pos-cart-note-add-${itemKey}`}
                        type="text"
                        value={item.noteAdd || ""}
                        onChange={(e) =>
                          updateCartItemModifiedRequest(item.cartId || item.id, {
                            noteWithout: item.noteWithout || "",
                            noteAdd: e.target.value,
                          })
                        }
                        onBlur={(e) =>
                          updateCartItemModifiedRequest(item.cartId || item.id, {
                            noteWithout: String(item.noteWithout || "").trim(),
                            noteAdd: String(e.target.value || "").trim(),
                          })
                        }
                        onKeyDown={(e) => e.stopPropagation()}
                        maxLength={80}
                        placeholder="Type Here"
                        className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface-muted px-2.5 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:border-primary/60 focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary/60"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.cartId || item.id)}
                    className="inline-flex items-center gap-1 px-4 py-1 font-bold text-white text-[12px] bg-destructive rounded-md transition-colors border border-border"
                    title="Delete item"
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                  {canEditCartItem(item) && (
                    <button
                      type="button"
                      onClick={() => handleEditCartItem(item)}
                      className="inline-flex bg-yellow-400 text-black items-center gap-1 px-4 py-1 text-[12px] font-bold rounded-md transition-colors border border-border"
                      title="Edit item options"
                      aria-label={`Edit ${item.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  {hasTableSession && (
                    <button
                      type="button"
                      onClick={() => handleOpenShiftModal(item)}
                      className="inline-flex bg-indigo-600 text-white items-center gap-1 px-3 py-1 text-[12px] font-bold rounded-md transition-colors border border-indigo-700 hover:bg-indigo-700"
                      title="Shift item to another seat or table"
                      aria-label={`Shift ${item.name}`}
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Shift</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2 bg-surface-muted rounded-md p-0.5">
                  <button
                    type="button"
                    onClick={() => updateQty(item.cartId || item.id, -1)}
                    className="w-8 h-8 rounded bg-surface shadow-sm flex items-center justify-center text-foreground hover:bg-surface-muted"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-bold text-sm w-4 text-center text-foreground">
                    {item.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQty(item.cartId || item.id, 1)}
                    className="w-8 h-8 rounded bg-surface shadow-sm flex items-center justify-center text-foreground hover:bg-surface-muted"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  };

  const addToCart = (product) => {
    if (productNeedsOptions(product)) {
      handleOpenOptions(product);
      return;
    }

    const rawPrice = product.price || 0;
    const dayRule = resolveProductDayDiscount(product, activeDayDiscounts);
    const dayDiscAmt = dayRule ? calcDayDiscountAmount(rawPrice, dayRule) : 0;
    const price = Math.max(0, rawPrice - dayDiscAmt);
    const itemTax = calculateItemTax(product, price);

    setCart((prev) =>
      mergeCartLines(
        prev,
        [
          {
            id: product._id,
            name: product.name,
            productCode: product.productCode || "",
            category: product.isTodaySpecial
              ? "Today Special"
              : product.category?.name || "ITEMS",
            isTodaySpecial: Boolean(product.isTodaySpecial),
            price,
            originalPrice: dayDiscAmt > 0 ? rawPrice : null,
            dayDiscount:
              dayDiscAmt > 0 && dayRule
                ? {
                  discountId: dayRule._id,
                  dayOfWeek: dayRule.dayOfWeek,
                  targetType: dayRule.targetType,
                  discountType: dayRule.discountType,
                  value: dayRule.value,
                  amountDeducted: dayDiscAmt,
                }
                : null,
            tax: itemTax,
            serviceCharge: 0,
            qty: 1,
            size: "Standard",
            sizes: [],
            preparationStyle: null,
            options: [],
            productType: product.productType === "BAR" ? "BAR" : "KITCHEN",
            choiceSelections: [],
            customDataSelections: [],
            noteWithout: "",
            noteAdd: "",
            notes: "",
            seatNumber: resolveLineSeatNumber(),
          },
        ],
        cartIdSeq,
      ),
    );
  };

  const addOfferToCart = (offer, selection = {}) => {
    if (!isOfferInDateRange(offer)) {
      toast.error("This offer is not valid today");
      return false;
    }
    const price = Number(offer.price) || 0;
    const itemTax = calculateOfferTax(offer, price);
    const inclusions = cleanOfferList(selection.inclusions ?? offer.inclusions);
    // Choices & drinks: at most one each
    const choices = cleanOfferList(selection.choices).slice(0, 1);
    const drinks = cleanOfferList(selection.drinks).slice(0, 1);
    const extras = buildOfferOptions({ inclusions, choices, drinks });
    const modifier = buildOfferCartModifier({ inclusions, choices, drinks });
    const notes = String(selection.notes ?? "").trim();

    setCart((prev) =>
      mergeCartLines(
        prev,
        [
          {
            id: offer._id,
            name: offer.name,
            productCode: "",
            category: OFFER_CATEGORY,
            price,
            tax: itemTax,
            serviceCharge: 0,
            qty: 1,
            size: "Standard",
            sizes: [],
            preparationStyle: null,
            options: extras,
            modifier,
            noteWithout: "",
            noteAdd: "",
            productType: "KITCHEN",
            isOffer: true,
            inclusions,
            choices,
            drinks,
            notes,
            seatNumber: resolveLineSeatNumber(),
          },
        ],
        cartIdSeq,
      ),
    );
    toast.success(`${offer.name} added`);
    return true;
  };

  const addOfferFromList = (offer) => {
    if (offerNeedsOptions(offer)) {
      handleOpenOfferOptions(offer);
      return;
    }
    addOfferToCart(offer);
  };

  const appendNonMergedCartLines = (prev, incoming, seqRef) => {
    const appended = incoming.map((line) => ({
      ...line,
      cartId: line.cartId || `c-${Date.now()}-${(seqRef.current += 1)}`,
    }));
    return [...prev, ...appended];
  };

  const buildDraftSnapshot = () => ({
    variantQtyBySize: { ...variantQtyBySize },
    addonQtyById: Object.fromEntries(
      Object.entries(addonQtyById).map(([k, v]) => [
        k,
        {
          ...v,
          choicesByGroup: v?.choicesByGroup
            ? JSON.parse(JSON.stringify(v.choicesByGroup))
            : {},
        },
      ]),
    ),
    selectedPreparationStyle,
    selectedVariantChoices: JSON.parse(JSON.stringify(selectedVariantChoices)),
    selectedVariantSubOptions: JSON.parse(
      JSON.stringify(selectedVariantSubOptions),
    ),
    selectedVariantDressings: JSON.parse(
      JSON.stringify(selectedVariantDressings),
    ),
    selectedProductChoices: JSON.parse(JSON.stringify(selectedProductChoices)),
    selectedProductSubOptions: JSON.parse(
      JSON.stringify(selectedProductSubOptions),
    ),
    selectedProductDressings: JSON.parse(
      JSON.stringify(selectedProductDressings),
    ),
    selectedCustomData: { ...selectedCustomData },
  });

  const hasCurrentModalSelection = () => {
    const hasVariants =
      Array.isArray(selectedProduct?.variants) &&
      selectedProduct.variants.length > 0;
    const vCount = Object.values(variantQtyBySize).filter((q) => q > 0).length;
    const aCount = Object.values(addonQtyById).filter(
      (e) => e?.qty > 0 && e?.addon,
    ).length;
    if (hasVariants) return vCount > 0 || aCount > 0;
    return true;
  };

  const summarizeDraftLines = (lines) => {
    const main = lines.filter((l) => l.size !== "Extra");
    const extras = lines.filter((l) => l.size === "Extra");
    const title = main.length
      ? main.map((l) => l.size || "Standard").join(", ")
      : extras.map((l) => `+ ${l.name}`).join(", ") || "Custom";

    const groups = [];
    const addToGroup = (label, values) => {
      const clean = values.filter(Boolean);
      if (!clean.length) return;
      const existing = groups.find(
        (g) => g.label.toLowerCase() === label.toLowerCase(),
      );
      if (existing) {
        const seen = new Set(existing.items);
        clean.forEach((v) => {
          if (!seen.has(v)) {
            existing.items.push(v);
            seen.add(v);
          }
        });
      } else {
        groups.push({ label, items: [...new Set(clean)] });
      }
    };

    for (const l of main) {
      if (l.preparationStyle) {
        const rawStyleLabel = String(
          l.preparationStyleLabel || selectedProduct?.preparationStyleLabel || "",
        ).trim();
        const styleGroupLabel =
          rawStyleLabel && !/^style of preparation$/i.test(rawStyleLabel)
            ? rawStyleLabel
            : "Style";
        addToGroup(styleGroupLabel, [l.preparationStyle]);
      }
      for (const cg of l.choiceSelections || []) {
        const sub = (cg.subChoices || [])
          .map((s) =>
            s?.subOption ? `${s.name} (${s.subOption})` : s?.name || "",
          )
          .filter(Boolean);
        addToGroup(cg.name || "Choice", sub);
      }
      for (const dg of l.dressingSelections || []) {
        const opts = (dg.options || [])
          .map((o) =>
            o?.subOptions?.length
              ? `${o.name} (${o.subOptions.join(", ")})`
              : o?.name || "",
          )
          .filter(Boolean);
        addToGroup(dg.name || "Options", opts);
      }
      for (const cd of l.customDataSelections || []) {
        if (cd.subChoices?.length) {
          addToGroup(cd.name || "Custom", cd.subChoices);
        }
      }
    }
    if (extras.length > 0) {
      addToGroup(
        "Addons",
        extras.map((e) => e.name).filter(Boolean),
      );
    }

    const total = lines.reduce((sum, l) => sum + getItemLineTotal(l), 0);
    return {
      title,
      groups: groups.map((g) => ({ label: g.label, value: g.items.join(", ") })),
      details: groups.map((g) => `${g.label}: ${g.items.join(", ")}`).join(" · "),
      total,
    };
  };

  const handleLoadDraftIntoModal = (draft) => {
    const s = draft.snapshot;
    setActiveDraftId(draft.id);
    setVariantQtyBySize({ ...(s.variantQtyBySize || {}) });
    setAddonQtyById(JSON.parse(JSON.stringify(s.addonQtyById || {})));
    setSelectedPreparationStyle(s.selectedPreparationStyle || "");
    setSelectedVariantChoices(
      JSON.parse(JSON.stringify(s.selectedVariantChoices || {})),
    );
    setSelectedVariantSubOptions(
      JSON.parse(JSON.stringify(s.selectedVariantSubOptions || {})),
    );
    setSelectedVariantDressings(
      JSON.parse(JSON.stringify(s.selectedVariantDressings || {})),
    );
    setSelectedProductChoices(
      JSON.parse(JSON.stringify(s.selectedProductChoices || {})),
    );
    setSelectedProductSubOptions(
      JSON.parse(JSON.stringify(s.selectedProductSubOptions || {})),
    );
    setSelectedProductDressings(
      JSON.parse(JSON.stringify(s.selectedProductDressings || {})),
    );
    setSelectedCustomData({ ...(s.selectedCustomData || {}) });
  };

  const handleRemoveDraftCustomization = (draftId) => {
    setDraftCustomizations((prev) => prev.filter((d) => d.id !== draftId));
    if (activeDraftId === draftId) {
      resetModalSelectionsOnly();
    }
  };

  const addModifiedItemToCart = ({ saveAsDraft = false } = {}) => {
    if (!selectedProduct) return;

    if (isOfferItem(selectedProduct)) {
      if (editingCartItem) {
        if (!isOfferInDateRange(selectedProduct)) {
          toast.error("This offer is not valid today");
          return;
        }
        const price = Number(selectedProduct.price) || 0;
        const itemTax = calculateOfferTax(selectedProduct, price);
        const inclusions = cleanOfferList(selectedOfferInclusions);
        const choices = cleanOfferList(selectedOfferChoices).slice(0, 1);
        const drinks = cleanOfferList(selectedOfferDrinks).slice(0, 1);
        const extras = buildOfferOptions({ inclusions, choices, drinks });
        const modifier = buildOfferCartModifier({ inclusions, choices, drinks });
        const updatedOfferLine = {
          ...editingCartItem,
          price,
          tax: itemTax,
          options: extras,
          modifier,
          inclusions,
          choices,
          drinks,
        };
        setCart((prev) => {
          const targetKey = editingCartItem.cartId || editingCartItem.id;
          const withoutEdited = prev.filter(
            (c) => (c.cartId || c.id) !== targetKey,
          );
          const matchIdx = withoutEdited.findIndex((c) =>
            isSameCartLine(c, updatedOfferLine),
          );
          if (matchIdx >= 0) {
            return mergeCartLines(withoutEdited, [updatedOfferLine], cartIdSeq);
          }
          const origIdx = prev.findIndex((c) => (c.cartId || c.id) === targetKey);
          const next = [...withoutEdited];
          if (origIdx >= 0) next.splice(origIdx, 0, updatedOfferLine);
          else next.push(updatedOfferLine);
          return next;
        });
        toast.success(`${selectedProduct.name} updated`);
        closeOptionsModal();
        return;
      }

      const offerChoices = cleanOfferList(selectedProduct.choices);
      const offerDrinks = cleanOfferList(selectedProduct.drinks);
      const added = addOfferToCart(selectedProduct, {
        inclusions: selectedOfferInclusions,
        choices: selectedOfferChoices.slice(0, 1),
        drinks: selectedOfferDrinks.slice(0, 1),
        notes: "",
      });
      if (added) closeOptionsModal();
      return;
    }

    const hasVariants =
      selectedProduct.variants && selectedProduct.variants.length > 0;
    const variantEntries = Object.entries(variantQtyBySize).filter(
      ([, qty]) => qty > 0,
    );
    const addonEntries = Object.values(addonQtyById).filter(
      (entry) => entry?.qty > 0 && entry?.addon,
    );

    if (
      hasVariants &&
      variantEntries.length === 0 &&
      addonEntries.length === 0
    ) {
      // If committing drafts with an empty active form, allow submitting saved drafts directly
      if (!saveAsDraft && hideOptionQty && !editingCartItem && draftCustomizations.length > 0) {
        const draftLines = draftCustomizations.flatMap((d) => d.lines);
        const seatNumber = resolveLineSeatNumber();
        const seatedLines = draftLines.map((line) => ({ ...line, seatNumber }));
        setCart((prev) => appendNonMergedCartLines(prev, seatedLines, cartIdSeq));
        closeOptionsModal();
        return;
      }
      toast.error("Select at least one variant");
      return;
    }

    for (const entry of addonEntries) {
      const nested = normalizeChoiceOptions(entry.addon?.choiceOptions);
      if (!nested.length) continue;
      const check = validateAddonNestedChoiceQtys(
        entry.addon,
        entry.qty,
        entry.choicesByGroup || {},
      );
      if (!check.ok) {
        toast.error(
          check.errors[0]?.message ||
          `Nested choices for ${entry.addon?.name || "addon"} must equal addon quantity.`,
        );
        return;
      }
    }

    const buildPricedSelections = (
      catalogGroups,
      pickedByIndex,
      { single = false, getSubOption } = {},
    ) =>
      normalizeChoiceOptions(catalogGroups)
        .map((group, index) => {
          const raw = pickedByIndex(index) || [];
          const labels = (single ? raw.slice(0, 1) : raw)
            .map((label) => getSubChoiceName(label))
            .filter(Boolean);
          const subChoices = labels
            .map((label) => {
              const opt = group.subChoices.find(
                (sub) => sub.name.toLowerCase() === label.toLowerCase(),
              );
              if (!opt) return null;
              const subOption = String(
                getSubOption?.(index, opt.name) || "",
              ).trim();
              return {
                name: opt.name,
                price: Number(opt.price) || 0,
                qty: 1,
                ...(subOption ? { subOption } : {}),
              };
            })
            .filter(Boolean);
          return { name: group.name, subChoices };
        })
        .filter((group) => group.subChoices.length > 0);

    const productChoiceSelections = buildPricedSelections(
      selectedProduct.choiceOptions,
      (index) => selectedProductChoices[index] || [],
      {
        getSubOption: (index, optName) =>
          selectedProductSubOptions[index]?.[optName] || "",
      },
    );

    const customDataSelections = normalizeCustomData(selectedProduct.customData)
      .map((group, groupIndex) => {
        const picked = String(selectedCustomData[groupIndex] || "").trim();
        return {
          name: group.name,
          subChoices: picked ? [picked] : [],
        };
      })
      .filter((group) => group.subChoices.length > 0);

    const buildVariantChoiceSelections = (variantKey, variant) =>
      buildPricedSelections(
        variant?.choiceOptions,
        (index) => selectedVariantChoices[variantKey]?.[index] || [],
        {
          single: true,
          getSubOption: (index, optName) =>
            selectedVariantSubOptions[variantKey]?.[index]?.[optName] || "",
        },
      );

    const productDressingSelections = normalizeDressingOptions(
      selectedProduct.dressingOptions,
    )
      .map((group, groupIndex) => {
        const groupMap = selectedProductDressings[groupIndex] || {};
        const options = group.options
          .map((opt, optIndex) => {
            const picked = Array.isArray(groupMap[optIndex])
              ? groupMap[optIndex]
              : [];
            if (!picked.length) return null;
            return {
              name: opt.name,
              price: Number(opt.price) > 0 ? Number(opt.price) : 0,
              subOptions: picked.filter(
                (sub) => !isHiddenKotDressingSubOption(sub),
              ),
            };
          })
          .filter(Boolean);
        if (!options.length) return null;
        return { name: group.name, options };
      })
      .filter(Boolean);

    const buildVariantDressingSelections = (variantKey, variant) =>
      normalizeDressingOptions(variant?.dressingOptions)
        .map((group, groupIndex) => {
          const groupMap = selectedVariantDressings[variantKey]?.[groupIndex] || {};
          const options = group.options
            .map((opt, optIndex) => {
              const picked = Array.isArray(groupMap[optIndex])
                ? groupMap[optIndex]
                : [];
              if (!picked.length) return null;
              return {
                name: opt.name,
                price: Number(opt.price) > 0 ? Number(opt.price) : 0,
                subOptions: picked.filter(
                  (sub) => !isHiddenKotDressingSubOption(sub),
                ),
              };
            })
            .filter(Boolean);
          if (!options.length) return null;
          return { name: group.name, options };
        })
        .filter(Boolean);

    const newLines = [];

    if (hasVariants) {
      variantEntries.forEach(([variantKey, qty]) => {
        const variant = selectedProduct.variants[Number(variantKey)];
        if (!variant) return;
        const size = variant.size;
        const rawUnitPrice = Number(variant.price) || 0;
        const dayRule = resolveProductDayDiscount(
          selectedProduct,
          activeDayDiscounts,
        );
        const dayDiscAmt = dayRule
          ? calcDayDiscountAmount(rawUnitPrice, dayRule)
          : 0;
        const unitPrice = Math.max(0, rawUnitPrice - dayDiscAmt);
        const options = [];
        if (selectedPreparationStyle) options.push(selectedPreparationStyle);
        const rawStyleLabel = String(
          selectedProduct.preparationStyleLabel || "",
        ).trim();
        const displayStyle = selectedPreparationStyle
          ? rawStyleLabel && !/^style of preparation$/i.test(rawStyleLabel)
            ? `${rawStyleLabel}: ${selectedPreparationStyle}`
            : selectedPreparationStyle
          : "";
        const parts = [`Size: ${size}`];
        if (displayStyle) parts.push(displayStyle);
        const choiceSelections = mergeChoiceSelections(
          productChoiceSelections,
          buildVariantChoiceSelections(variantKey, variant),
        );
        const dressingSelections = mergeDressingSelections(
          productDressingSelections,
          buildVariantDressingSelections(variantKey, variant),
        );
        const choiceUnit = choiceSelectionsUnitTotal({ choiceSelections });
        const dressingUnit = dressingSelectionsUnitTotal({ dressingSelections });
        const unitTax = calculateItemTax(
          selectedProduct,
          unitPrice + choiceUnit + dressingUnit,
        );

        newLines.push({
          id: selectedProduct._id,
          name: selectedProduct.name,
          productCode: selectedProduct.productCode || "",
          category: selectedProduct.isTodaySpecial
            ? "Today Special"
            : selectedProduct.category?.name || "ITEMS",
          isTodaySpecial: Boolean(selectedProduct.isTodaySpecial),
          price: unitPrice,
          originalPrice: dayDiscAmt > 0 ? rawUnitPrice : null,
          dayDiscount:
            dayDiscAmt > 0 && dayRule
              ? {
                discountId: dayRule._id,
                dayOfWeek: dayRule.dayOfWeek,
                targetType: dayRule.targetType,
                discountType: dayRule.discountType,
                value: dayRule.value,
                amountDeducted: dayDiscAmt,
              }
              : null,
          tax: unitTax,
          serviceCharge: 0,
          qty,
          size,
          sizes: [size],
          preparationStyle: selectedPreparationStyle || null,
          preparationStyleLabel: selectedPreparationStyle
            ? selectedProduct.preparationStyleLabel || null
            : null,
          options,
          productType:
            selectedProduct.productType === "BAR" ? "BAR" : "KITCHEN",
          modifier: parts.join(" | "),
          choiceSelections,
          dressingSelections,
          customDataSelections,
          noteWithout: "",
          noteAdd: "",
          notes: "",
        });
      });
    } else if (!editingCartItem || !isStandaloneExtraLine(editingCartItem)) {
      const rawUnitPrice = selectedProduct.price || 0;
      const dayRule = resolveProductDayDiscount(
        selectedProduct,
        activeDayDiscounts,
      );
      const dayDiscAmt = dayRule
        ? calcDayDiscountAmount(rawUnitPrice, dayRule)
        : 0;
      const unitPrice = Math.max(0, rawUnitPrice - dayDiscAmt);
      const choiceUnit = choiceSelectionsUnitTotal({
        choiceSelections: productChoiceSelections,
      });
      const dressingUnit = dressingSelectionsUnitTotal({
        dressingSelections: productDressingSelections,
      });
      const unitTax = calculateItemTax(
        selectedProduct,
        unitPrice + choiceUnit + dressingUnit,
      );
      const options = [];
      if (selectedPreparationStyle) options.push(selectedPreparationStyle);
      newLines.push({
        id: selectedProduct._id,
        name: selectedProduct.name,
        productCode: selectedProduct.productCode || "",
        category: selectedProduct.isTodaySpecial
          ? "Today Special"
          : selectedProduct.category?.name || "ITEMS",
        isTodaySpecial: Boolean(selectedProduct.isTodaySpecial),
        price: unitPrice,
        originalPrice: dayDiscAmt > 0 ? rawUnitPrice : null,
        dayDiscount:
          dayDiscAmt > 0 && dayRule
            ? {
              discountId: dayRule._id,
              dayOfWeek: dayRule.dayOfWeek,
              targetType: dayRule.targetType,
              discountType: dayRule.discountType,
              value: dayRule.value,
              amountDeducted: dayDiscAmt,
            }
            : null,
        tax: unitTax,
        serviceCharge: 0,
        qty: editingCartItem ? Math.max(1, Number(editingCartItem.qty) || 1) : 1,
        size: "Standard",
        sizes: [],
        preparationStyle: selectedPreparationStyle || null,
        preparationStyleLabel: selectedPreparationStyle
          ? selectedProduct.preparationStyleLabel || null
          : null,
        options,
        productType: selectedProduct.productType === "BAR" ? "BAR" : "KITCHEN",
        modifier: (() => {
          if (!selectedPreparationStyle) return undefined;
          const lbl = String(selectedProduct.preparationStyleLabel || "").trim();
          return lbl && !/^style of preparation$/i.test(lbl)
            ? `${lbl}: ${selectedPreparationStyle}`
            : selectedPreparationStyle;
        })(),
        choiceSelections: productChoiceSelections,
        dressingSelections: productDressingSelections,
        customDataSelections,
        noteWithout: "",
        noteAdd: "",
        notes: "",
      });
    }

    addonEntries.forEach((entry) => {
      const addon = entry.addon;
      const unitPrice = Number(addon.price) || 0;
      const addonChoiceSelections = buildAddonChoiceSelectionsFromQtyMaps(
        addon,
        entry.choicesByGroup || {},
      );
      const addonChoiceAbs = addonChoiceSelectionsLineTotal({
        addonChoiceSelections,
      });
      const taxableUnit =
        unitPrice +
        (entry.qty > 0 ? addonChoiceAbs / entry.qty : addonChoiceAbs);
      const unitTax = calculateItemTax(selectedProduct, taxableUnit);
      const choiceSummary = addonChoiceSelections
        .map(
          (group) =>
            `${group.name}: ${group.subChoices.map(formatChoiceChipLabel).join(", ")}`,
        )
        .join(" · ");
      newLines.push({
        id: selectedProduct._id,
        name: addon.name || selectedProduct.name,
        productCode: selectedProduct.productCode || "",
        category: selectedProduct.isTodaySpecial
          ? "Today Special"
          : selectedProduct.category?.name || "ITEMS",
        isTodaySpecial: Boolean(selectedProduct.isTodaySpecial),
        price: unitPrice,
        tax: unitTax,
        serviceCharge: 0,
        qty: entry.qty,
        size: "Extra",
        sizes: [],
        preparationStyle: null,
        // Kept for server-side addon pricing; display filters the duplicate name
        options: [addon.name],
        productType: selectedProduct.productType === "BAR" ? "BAR" : "KITCHEN",
        modifier: choiceSummary || undefined,
        addonChoiceSelections,
        noteWithout: "",
        noteAdd: "",
        notes: "",
      });
    });

    if (newLines.length === 0) {
      toast.error("Select a variant or extra");
      return;
    }

    if (saveAsDraft && hideOptionQty && !editingCartItem) {
      const snap = buildDraftSnapshot();
      const draftId =
        activeDraftId ||
        `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const sectionId = `sec-${draftId}`;
      const taggedLines = newLines.map((line) => ({
        ...line,
        groupSectionId: sectionId,
      }));
      const summary = summarizeDraftLines(taggedLines);
      const draftEntry = {
        id: draftId,
        snapshot: snap,
        lines: taggedLines,
        ...summary,
      };
      setDraftCustomizations((prev) => {
        const idx = prev.findIndex((d) => d.id === draftId);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = draftEntry;
          return copy;
        }
        return [...prev, draftEntry];
      });
      toast.success(
        activeDraftId
          ? "Customized section updated"
          : "Section added — customize next item",
      );
      resetModalSelectionsOnly();
      return;
    }

    if (editingCartItem) {
      const seatNumber =
        editingCartItem.seatNumber !== undefined
          ? editingCartItem.seatNumber
          : resolveLineSeatNumber();
      const [primaryLine, ...restLines] = newLines;
      const preservedSectionId =
        editingCartItem.groupSectionId ||
        (hideOptionQty && restLines.length > 0
          ? `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : null);
      const extraLines = restLines.map((line) => ({
        ...line,
        seatNumber,
        groupSectionId: preservedSectionId,
      }));
      const preservedCustomExtras = Array.isArray(editingCartItem.customExtras)
        ? editingCartItem.customExtras
        : [];
      const customSum = customExtrasUnitTotal(preservedCustomExtras);
      const primaryChoiceUnit = choiceSelectionsUnitTotal(primaryLine);
      const primaryAddonAbs = addonChoiceSelectionsLineTotal(primaryLine);
      const primaryQty = Math.max(1, Number(primaryLine.qty) || 1);
      const updatedPrimary = {
        ...primaryLine,
        cartId: editingCartItem.cartId,
        groupSectionId: preservedSectionId,
        seatNumber,
        noteWithout: editingCartItem.noteWithout || "",
        noteAdd: editingCartItem.noteAdd || "",
        notes: editingCartItem.notes || "",
        ...(preservedCustomExtras.length > 0
          ? {
            customExtras: preservedCustomExtras,
            tax: calculateItemTax(
              selectedProduct,
              Number(primaryLine.price || 0) +
              customSum +
              primaryChoiceUnit +
              primaryAddonAbs / primaryQty,
            ),
          }
          : {}),
      };
      setCart((prev) => {
        const targetKey = editingCartItem.cartId || editingCartItem.id;
        const isEditingMain = !isStandaloneExtraLine(editingCartItem);
        const oldSectionId = editingCartItem.groupSectionId;
        const editedSeat = normalizeCartSeatNumber(editingCartItem.seatNumber);
        const withoutEdited = prev.filter((c) => {
          if ((c.cartId || c.id) === targetKey) return false;
          if (
            isEditingMain &&
            oldSectionId &&
            isStandaloneExtraLine(c) &&
            c.groupSectionId === oldSectionId &&
            normalizeCartSeatNumber(c.seatNumber) === editedSeat
          ) {
            return false;
          }
          return true;
        });
        const matchIdx = withoutEdited.findIndex((c) =>
          isSameCartLine(c, updatedPrimary),
        );
        let next;
        if (matchIdx >= 0 && !hideOptionQty) {
          next = mergeCartLines(withoutEdited, [updatedPrimary], cartIdSeq);
        } else {
          const origIdx = prev.findIndex((c) => (c.cartId || c.id) === targetKey);
          const safeIdx = Math.min(Math.max(0, origIdx), withoutEdited.length);
          next = [...withoutEdited];
          if (origIdx >= 0) next.splice(safeIdx, 0, updatedPrimary);
          else next.push(updatedPrimary);
        }
        return extraLines.length > 0
          ? hideOptionQty
            ? appendNonMergedCartLines(next, extraLines, cartIdSeq)
            : mergeCartLines(next, extraLines, cartIdSeq)
          : next;
      });
      toast.success(`${selectedProduct.name} updated`);
      closeOptionsModal();
      return;
    }

    const seatNumber = resolveLineSeatNumber();
    if (hideOptionQty) {
      const allLines = [];
      let replacedActive = false;
      const activeSectionId = activeDraftId
        ? `sec-${activeDraftId}`
        : `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const taggedNewLines = newLines.map((line) => ({
        ...line,
        groupSectionId: activeSectionId,
      }));
      for (const d of draftCustomizations) {
        if (activeDraftId && d.id === activeDraftId) {
          allLines.push(...taggedNewLines);
          replacedActive = true;
        } else {
          const fallbackSecId = `sec-${d.id}`;
          allLines.push(
            ...d.lines.map((line) => ({
              ...line,
              groupSectionId: line.groupSectionId || fallbackSecId,
            })),
          );
        }
      }
      if (!replacedActive) {
        allLines.push(...taggedNewLines);
      }
      const seatedLines = allLines.map((line) => ({ ...line, seatNumber }));
      setCart((prev) => appendNonMergedCartLines(prev, seatedLines, cartIdSeq));
      closeOptionsModal();
      return;
    }
    const seatedLines = newLines.map((line) => ({ ...line, seatNumber }));
    setCart((prev) => mergeCartLines(prev, seatedLines, cartIdSeq));
    closeOptionsModal();
  };

  const updateQty = (id, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id === id || item.cartId === id) {
            const newQty = item.qty + delta;
            return newQty > 0 ? { ...item, qty: newQty } : item;
          }
          return item;
        })
        .filter((item) => item.qty > 0),
    );
  };

  const updateCartItemModifiedRequest = (id, { noteWithout, noteAdd }) => {
    const nextWithout = String(noteWithout ?? "");
    const nextAdd = String(noteAdd ?? "");
    setCart((prev) =>
      prev.map((item) =>
        item.id === id || item.cartId === id
          ? {
            ...item,
            noteWithout: nextWithout,
            noteAdd: nextAdd,
            notes: buildModifiedRequestRemark(nextWithout, nextAdd),
          }
          : item,
      ),
    );
  };

  const addCustomExtraToCartItem = (id, extra) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id && item.cartId !== id) return item;
        const nextExtras = normalizeCustomExtras([
          ...(item.customExtras || []),
          extra,
        ]);
        const basePrice = Number(item.price) || 0;
        const customSum = customExtrasUnitTotal(nextExtras);
        const choiceUnit = choiceSelectionsUnitTotal(item);
        const qty = Math.max(0, Number(item.qty) || 0);
        const addonAbs = addonChoiceSelectionsLineTotal(item);
        return {
          ...item,
          customExtras: nextExtras,
          tax: calculateItemTax(
            item,
            basePrice +
            customSum +
            choiceUnit +
            (qty > 0 ? addonAbs / qty : addonAbs),
          ),
        };
      }),
    );
  };

  const removeCustomExtraFromCartItem = (id, extraIndex) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id && item.cartId !== id) return item;
        const current = normalizeCustomExtras(item.customExtras);
        const nextExtras = current.filter((_, index) => index !== extraIndex);
        const basePrice = Number(item.price) || 0;
        const customSum = customExtrasUnitTotal(nextExtras);
        const choiceUnit = choiceSelectionsUnitTotal(item);
        const qty = Math.max(0, Number(item.qty) || 0);
        const addonAbs = addonChoiceSelectionsLineTotal(item);
        return {
          ...item,
          customExtras: nextExtras,
          tax: calculateItemTax(
            item,
            basePrice +
            customSum +
            choiceUnit +
            (qty > 0 ? addonAbs / qty : addonAbs),
          ),
        };
      }),
    );
  };

  const removeFromCart = (id) => {
    setCart((prev) => prev.filter((item) => (item.cartId || item.id) !== id));
  };

  const removeGroupFromCart = (itemsToRemove) => {
    const keys = new Set(
      (itemsToRemove || []).map((item) => item.cartId || item.id),
    );
    setCart((prev) => prev.filter((item) => !keys.has(item.cartId || item.id)));
  };

  const getDisplayTableNo = () => {
    const table =
      sessionData?.tableNumber ||
      sessionData?.tableNumbers ||
      activeOrder?.tableNo ||
      (sessionId === "new" ? guestTable : "") ||
      "";
    return formatTableLocation(
      table,
      sessionData?.floorName || activeOrder?.floorName,
    );
  };

  const resolvePartyName = (nameOverride) => {
    const trimmed = (nameOverride ?? guestName ?? "").trim();
    if (trimmed) return trimmed;
    if (isStaffOrder) return "Staff";
    return "";
  };

  const submitOrder = async ({
    partyName,
    staffForId = null,
    staffReason = null,
  }) => {
    const orderSource = isTakeAway
      ? "WALK_IN"
      : isStaffOrder
        ? "STAFF"
        : isLegacyNew
          ? "POS"
          : undefined;

    try {
      setIsSubmitting(true);
      const items = cart.map((item) => {
        const noteWithout = String(item.noteWithout || "").trim();
        const noteAdd = String(item.noteAdd || "").trim();
        const builtNotes = buildModifiedRequestRemark(noteWithout, noteAdd);
        return {
          ...item,
          noteWithout,
          noteAdd,
          notes: builtNotes || String(item.notes || "").trim(),
        };
      });
      const payload = {
        items,
        subTotal: subtotal,
        taxTotal: totalTax,
        serviceChargeTotal: 0,
        serviceChargeName: null,
        discountTotal: discountAmount,
        discountCode: appliedDiscount ? appliedDiscount.code : null,
        totalAmount: total,
        specialNote: orderNote,
        sessionId: hasTableSession ? sessionId : null,
        orderId: activeOrder?._id || undefined,
        tableNo: isLegacyNew ? guestTable : undefined,
        guestName: partyName,
        partyName,
        contactNumber: guestPhone.trim() || null,
        guestCountryCode: guestPhone.trim() ? guestCountryCode : null,
        guestEmail: guestEmail.trim() || null,
        guestCount: sessionData?.guestCount ?? null,
        orderType: orderType,
        source: orderSource,
        staffForId: staffForId || undefined,
        staffOrderReason: staffReason || undefined,
      };

      const res = await fetch("/api/orders/employee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (json.success) {
        const ticketType = json.data.ticketType || "KOT";
        const isBarTicket = ticketType === "BAR_RECEIPT";
        toast.success(
          isBarTicket ? "Bar ticket created!" : "Order sent to kitchen!",
        );
        setIsKitchenModalOpen(false);
        setIsStaffModalOpen(false);
        setGuestName(partyName);
        setActiveOrder((prev) => ({
          ...(prev || {}),
          ...json.data,
          processedByName: json.data.processedByName || prev?.processedByName,
        }));
        setOrderStatus("PENDING");
        const syncedCart = json.data.items?.length
          ? buildCartFromOrderItems(json.data.items)
          : cart;
        syncCartIdSeqFromItems(cartIdSeq, syncedCart);
        setCart(syncedCart);
        setKotCartFingerprint(getCartFingerprint(syncedCart));
        if (json.data.discountCode) {
          setAppliedDiscount({
            code: json.data.discountCode,
            value: Number(json.data.discountTotal || 0),
            type: "$",
          });
        }

        if (isDirectOrder && json.data._id) {
          sessionStorage.setItem(directOrderStorageKey, json.data._id);
        }

        if (json.data.kotPayload && json.data.kotPayload.length > 0) {
          const printPayload = {
            ...json.data,
            partyName,
            guestName: partyName,
            source: json.data.source || orderSource,
            tableNo: isDirectOrder ? undefined : json.data.tableNo,
            guestCount: sessionData?.guestCount ?? json.data.guestCount ?? null,
          };
          setPrintOrderData(printPayload);
          setPrintKotItems(json.data.kotPayload);
          if (json.data.restaurantName) {
            setRestaurantDetails((prev) => ({
              ...prev,
              name: json.data.restaurantName,
            }));
          }
          setPrintType(isBarTicket ? "bar" : "kot");
          setIsPrePaymentPrint(false);
          setRedirectAfterPrint(false);
          setPendingReleaseAfterPrint(false);
          setPendingLeaveAfterPrint(false);
          setIsPrintModalOpen(true);
        }
      } else {
        toast.error(json.message);
      }
    } catch (err) {
      toast.error("Failed to place order.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendToKitchen = () => {
    if (cart.length === 0 || hasSentKot) return;
    if (isStaffOrder) {
      setIsStaffModalOpen(true);
      return;
    }
    setIsKitchenModalOpen(true);
  };

  const handleConfirmKitchen = async () => {
    if (isLegacyNew && !guestName.trim() && !guestTable.trim()) {
      toast.error("Enter a party name or table number.");
      return;
    }

    const email = guestEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Enter a valid email or leave it blank.");
      return;
    }

    const phoneDigits = guestPhone.replace(/\D/g, "");
    if (guestPhone.trim() && phoneDigits.length < 7) {
      toast.error("Enter a valid phone number or leave it blank.");
      return;
    }

    const partyName = resolvePartyName();
    await submitOrder({ partyName });
  };

  const handleConfirmStaff = async () => {
    if (!selectedStaffId) {
      toast.error("Please select a staff member.");
      return;
    }
    const selectedEmployee = employees.find(
      (emp) => String(emp.id || emp._id) === String(selectedStaffId),
    );
    const partyName = selectedEmployee?.name || "Staff";
    await submitOrder({
      partyName,
      staffForId: selectedStaffId,
      staffReason: staffOrderReason.trim() || null,
    });
  };

  const subtotal = cart.reduce((sum, item) => sum + getItemLineTotal(item), 0);
  const rawTotalTax = cart.reduce((sum, item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const choiceUnit = choiceSelectionsUnitTotal(item);
    const addonAbs = addonChoiceSelectionsLineTotal(item);
    const taxableUnit =
      (Number(item.price) || 0) +
      customExtrasUnitTotal(item.customExtras) +
      choiceUnit +
      (qty > 0 ? addonAbs / qty : addonAbs);
    const unitTax = calculateItemTax(item, taxableUnit);
    return sum + unitTax * qty;
  }, 0);
  const discountAmount = appliedDiscount
    ? appliedDiscount.type === "%"
      ? (subtotal * appliedDiscount.value) / 100
      : Math.min(appliedDiscount.value, subtotal)
    : 0;
  const taxableRatio =
    subtotal > 0 ? Math.max(0, subtotal - discountAmount) / subtotal : 1;
  const totalTax = Math.round(rawTotalTax * taxableRatio * 100) / 100;
  const total = Math.max(0, subtotal - discountAmount + totalTax);

  const cartFingerprintNow = getCartFingerprint(cart);
  const hasUnsentCartChanges =
    cart.length > 0 &&
    (kotCartFingerprint == null || kotCartFingerprint !== cartFingerprintNow);
  // KOT is "sent" only when the live cart still matches what was last ticketed.
  // New seat items must re-enable Kitchen / KOT even if an earlier seat was paid.
  const hasSentKot =
    Boolean(activeOrder) && orderStatus !== "Draft" && !hasUnsentCartChanges;
  const serverMarkedPaid =
    orderStatus === "PAID" ||
    String(activeOrder?.paymentStatus || "").toUpperCase() === "PAID";
  // Stay "paid" in the UI only while there is nothing new to send to kitchen.
  const isPaid = serverMarkedPaid && !hasUnsentCartChanges;
  const isPartialPay =
    String(activeOrder?.paymentStatus || "").toUpperCase() === "PARTIAL" ||
    (serverMarkedPaid && hasUnsentCartChanges);
  const canCollectPayment = canPayFromCreateOrder(currentUser?.role);
  const canPay = hasSentKot && cart.length > 0 && !isPaid;
  const unsettledSeatNumbers = getUnsettledSeatNumbers({
    items: activeOrder?.items || cart,
    paymentSplits: activeOrder?.paymentSplits,
  });
  const hasUnsettledSeatsWithItems = unsettledSeatNumbers.length > 0;
  /** Pay Now / Pay remaining — any unpaid seat with KOT items (empty seats ignored). */
  const canPayBill = canPay && hasUnsettledSeatsWithItems;

  // After KOT, persisted order totals are authoritative (server reprices items).
  const billingSubtotal =
    hasSentKot && activeOrder?.subTotal != null
      ? Number(activeOrder.subTotal)
      : subtotal;
  const billingTaxTotal =
    hasSentKot && activeOrder?.taxTotal != null
      ? Number(activeOrder.taxTotal)
      : totalTax;
  const billingDiscount =
    hasSentKot && activeOrder?.discountTotal != null
      ? Number(activeOrder.discountTotal)
      : discountAmount;
  const billingTotal = billingSubtotal - billingDiscount + billingTaxTotal;

  const buildPaymentReturnTo = () =>
    hasTableSession
      ? `/sales/orders/${sessionId}`
      : `/sales/orders/${sessionId}${queryOrderId ? `?orderId=${queryOrderId}` : ""
      }`;

  const handlePrintBill = () => {
    if (!hasSentKot || !activeOrder?._id) {
      toast.error("Send the order to kitchen (KOT) before printing the bill.");
      return;
    }
    if (hasUnsentCartChanges) {
      toast.error("Send new items to kitchen (KOT) before printing the bill.");
      return;
    }
    setIsSplitPrintModalOpen(true);
  };

  const handleConfirmSplitPrintSlips = (slips) => {
    setIsSplitPrintModalOpen(false);
    setPrintBillSlips(Array.isArray(slips) && slips.length > 0 ? slips : null);
    setPrintOrderData(activeOrder);
    setPrintKotItems(activeOrder.items || []);
    setPrintTaxBreakdown(activeOrder.taxBreakdown || []);
    setPrintType("customer");
    setIsPrePaymentPrint(true);
    setRedirectAfterPrint(false);
    setPendingReleaseAfterPrint(false);
    setPendingLeaveAfterPrint(false);
    setIsPrintModalOpen(true);
  };

  const openPaymentModal = () => {
    if (orderStatus === "PAID" || isPaid) return;

    if (!hasSentKot) {
      toast.error("Send the order to kitchen (KOT) before taking payment.");
      return;
    }
    if (!activeOrder?._id) {
      toast.error("Send the order to kitchen (KOT) before taking payment.");
      return;
    }
    if (!hasUnsettledSeatsWithItems) {
      toast.error("No unpaid seats with ordered items.");
      return;
    }

    // One unpaid seat left (and prior splits were seat-based) → open that seat directly;
    // otherwise open remaining balance payment view.
    const seatBasedPartial = isSeatBasedPaymentSplits(
      activeOrder?.paymentSplits,
      activeOrder?.items || cart,
    );
    if (isPartialPay && seatBasedPartial && unsettledSeatNumbers.length === 1) {
      openSeatPayment(unsettledSeatNumbers[0]);
      return;
    }

    const q = new URLSearchParams();
    if (hasTableSession && sessionId) q.set("sessionId", String(sessionId));
    q.set("returnTo", buildPaymentReturnTo());
    if (isPartialPay) q.set("remaining", "1");
    router.push(`/sales/payment/${activeOrder._id}?${q.toString()}`);
  };

  const openSeatPayment = (seatNumber) => {
    if (isPaid) return;
    if (!hasSentKot || !activeOrder?._id) {
      toast.error("Send the order to kitchen (KOT) before taking payment.");
      return;
    }
    if (isSeatSettled(activeOrder?.paymentSplits, seatNumber, activeOrder)) {
      toast.error(`${formatSeatLabel(seatNumber)} has already been paid.`);
      return;
    }
    const q = new URLSearchParams();
    if (hasTableSession && sessionId) q.set("sessionId", String(sessionId));
    q.set("returnTo", buildPaymentReturnTo());
    q.set("seat", seatNumber == null ? "table" : String(seatNumber));
    router.push(`/sales/payment/${activeOrder._id}?${q.toString()}`);
  };

  const confirmReleaseSeat = async () => {
    if (!seatReleaseTarget || !activeOrder?._id || !sessionId) return;
    setIsReleasingSeat(true);
    try {
      const res = await fetch("/api/sales/sessions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          action: "RELEASE_SEAT",
          orderId: activeOrder._id,
          seatNumber:
            seatReleaseTarget.seatNumber == null
              ? "table"
              : seatReleaseTarget.seatNumber,
        }),
      });
      const json = await res.json();
      if (!json.success) {
        toast.error(json.message || "Could not release seat");
        return;
      }
      toast.success(`${seatReleaseTarget.label} released`);
      setActiveOrder((prev) =>
        prev
          ? {
            ...prev,
            releasedSeats: json.data?.releasedSeats || [
              ...(Array.isArray(prev.releasedSeats)
                ? prev.releasedSeats
                : []),
              seatReleaseTarget.seatNumber,
            ],
          }
          : prev,
      );
      setSeatReleaseTarget(null);
    } catch {
      toast.error("Could not release seat");
    } finally {
      setIsReleasingSeat(false);
    }
  };

  const loadFloorSnapshot = useCallback(async ({ silent = false } = {}) => {
    const floorId =
      sessionData?.floor?._id || sessionData?.floor || sessionFloorIdRef.current || "";
    if (!silent) setIsLoadingFloorSnapshot(true);
    try {
      const res = await employeeFetch(
        `/api/sales/floor${floorId ? `?floorId=${encodeURIComponent(String(floorId))}` : ""}`,
      );
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        setFloorSnapshot({
          tables: json.data.tables || [],
          sessions: json.data.sessions || [],
        });
        return json.data;
      }
    } catch {
      if (!silent) toast.error("Failed to load floor tables");
    } finally {
      if (!silent) setIsLoadingFloorSnapshot(false);
    }
    return null;
  }, [sessionData?.floor]);

  const currentPrimaryTableId = String(
    sessionData?.primaryTable?._id || sessionData?.primaryTable || "",
  );

  // Quietly load floor snapshot once session is ready so the navbar order switcher
  // and seat badges stay up to date without waiting for a modal click.
  useEffect(() => {
    if (!hasTableSession || !currentPrimaryTableId) return;
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) {
        await loadFloorSnapshot({ silent: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hasTableSession, currentPrimaryTableId, sessionId, loadFloorSnapshot]);

  const tableActiveSessions = useMemo(() => {
    if (!currentPrimaryTableId) return [];
    return (floorSnapshot.sessions || []).filter(
      (s) =>
        String(s.tableId) === currentPrimaryTableId ||
        (s.linkedTableIds || []).includes(currentPrimaryTableId),
    );
  }, [floorSnapshot.sessions, currentPrimaryTableId]);

  const currentTableSnapshot = useMemo(
    () =>
      (floorSnapshot.tables || []).find(
        (t) => String(t.id) === currentPrimaryTableId,
      ) || null,
    [floorSnapshot.tables, currentPrimaryTableId],
  );

  const handleOpenShiftModal = async (item) => {
    const currentSeat = normalizeCartSeatNumber(item.seatNumber);
    if (
      activeOrder &&
      (isSeatSettled(activeOrder.paymentSplits, currentSeat, activeOrder) ||
        isSeatReleased(activeOrder.releasedSeats, currentSeat))
    ) {
      toast.error("Cannot shift an item from a paid or released seat.");
      return;
    }
    setShiftTargetItem(item);
    setShiftQty(Math.max(1, Number(item.qty) || 1));
    setShiftTab("SAME_TABLE");
    setShiftTargetSeat(currentSeat == null ? (sessionSeatNumbers[0] ?? 1) : null);
    setShiftTargetTableId("");
    setShiftTargetSessionId("");
    setShiftLinkOverflow(false);
    if (hasTableSession) {
      await loadFloorSnapshot();
    }
  };

  const handleSwitchTableSession = useCallback(
    async (targetSessionId) => {
      const nextId = String(targetSessionId || "").trim();
      if (!nextId || nextId === String(sessionId)) return;

      setIsSwitchingSession(true);
      setSessionId(nextId);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/sales/orders/${nextId}`);
      }

      try {
        const [sessionRes, orderRes] = await Promise.all([
          fetch(`/api/sales/sessions?sessionId=${encodeURIComponent(nextId)}`),
          fetch(`/api/orders/employee?sessionId=${encodeURIComponent(nextId)}`),
        ]);
        const [sessionJson, orderJson] = await Promise.all([
          sessionRes.json(),
          orderRes.json(),
        ]);

        if (sessionJson.success && sessionJson.data) {
          const currentSession = sessionJson.data;
          const tableNumber =
            currentSession.tableNumber ||
            currentSession.tableNumbers ||
            currentSession.primaryTable?.tableNumber ||
            null;
          const floorName =
            currentSession.floor?.name || currentSession.floorName || null;
          const sessionFloorId = persistSalesFloorId(
            currentSession.floorId ||
            currentSession.floor?._id ||
            currentSession.floor,
          );
          if (sessionFloorId) sessionFloorIdRef.current = sessionFloorId;
          setSessionData({
            ...currentSession,
            tableNumber,
            floorName,
            floorId: sessionFloorId,
          });
          if (tableNumber) setGuestTable(tableNumber);
        }

        seatAccordionInitRef.current = false;
        setCollapsedSeatKeys(new Set());

        if (orderJson.success && orderJson.data) {
          const existingOrder = orderJson.data;
          setActiveOrder(existingOrder);
          const orderFloorId = persistSalesFloorId(
            existingOrder.floorId || existingOrder.floor,
          );
          if (orderFloorId && !sessionFloorIdRef.current) {
            sessionFloorIdRef.current = orderFloorId;
          }
          setOrderStatus(existingOrder.status);
          setOrderNote(existingOrder.specialNote || "");
          setGuestName(existingOrder.partyName || existingOrder.guestName || "");
          setGuestPhone(existingOrder.contactNumber || "");
          if (existingOrder.guestCountryCode) {
            setGuestCountryCode(existingOrder.guestCountryCode);
          }
          setGuestEmail(existingOrder.guestEmail || "");

          const restoredCart = buildCartFromOrderItems(existingOrder.items);
          syncCartIdSeqFromItems(cartIdSeq, restoredCart);
          setCart(restoredCart);
          setKotCartFingerprint(getCartFingerprint(restoredCart));

          if (existingOrder.discountCode) {
            setAppliedDiscount({
              code: existingOrder.discountCode,
              value: existingOrder.discountTotal,
              type: "$",
            });
          } else {
            setAppliedDiscount(null);
          }
        } else {
          setActiveOrder(null);
          setOrderStatus("Draft");
          setOrderNote("");
          setGuestName("");
          setGuestPhone("");
          setGuestEmail("");
          setCart([]);
          setKotCartFingerprint(null);
          setAppliedDiscount(null);
        }
      } catch {
        toast.error("Failed to switch order");
      } finally {
        setIsSwitchingSession(false);
      }
    },
    [sessionId],
  );

  const handleConfirmShiftItem = async () => {
    if (!shiftTargetItem) return;
    const item = shiftTargetItem;
    const itemQty = Math.max(1, Number(item.qty) || 1);
    const qtyToMove = Math.min(itemQty, Math.max(1, Number(shiftQty) || 1));
    const currentSeat = normalizeCartSeatNumber(item.seatNumber);

    // Check if item exists on server activeOrder
    const savedServerItem = activeOrder?.items?.find(
      (it) =>
        (item._id && it._id && String(it._id) === String(item._id)) ||
        (item.cartId && it.cartId && String(it.cartId) === String(item.cartId)),
    );

    if (shiftTab === "SAME_TABLE" && !savedServerItem) {
      const nextSeat = normalizeCartSeatNumber(shiftTargetSeat);
      if (nextSeat === currentSeat) {
        toast.error("Item is already on that seat.");
        return;
      }
      setCart((prev) => {
        const updated = [];
        for (const c of prev) {
          if ((c.cartId || c.id) !== (item.cartId || item.id)) {
            updated.push(c);
            continue;
          }
          if (qtyToMove < itemQty) {
            updated.push({ ...c, qty: itemQty - qtyToMove });
            updated.push({
              ...c,
              cartId: `shift-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              qty: qtyToMove,
              seatNumber: nextSeat,
            });
          } else {
            updated.push({ ...c, seatNumber: nextSeat });
          }
        }
        return updated;
      });
      toast.success(`Moved to ${formatSeatAccordionLabel(nextSeat)}`);
      setShiftTargetItem(null);
      return;
    }

    if (!activeOrder?._id) {
      toast.error("Send KOT first before shifting items to another table.");
      return;
    }

    if (shiftTab === "OTHER_TABLE" && !shiftTargetTableId && !shiftTargetSessionId) {
      toast.error("Select a target table or party.");
      return;
    }

    setIsShiftingItem(true);
    try {
      const payload = {
        sourceOrderId: activeOrder._id,
        itemId: savedServerItem?._id || item._id || undefined,
        cartId: savedServerItem?.cartId || item.cartId || undefined,
        qtyToMove,
        mode:
          shiftTab === "OTHER_TABLE" && shiftLinkOverflow
            ? "LINK_OVERFLOW_TABLE"
            : shiftTab === "SAME_TABLE"
              ? "SAME_SESSION"
              : "MOVE_TO_SESSION",
        targetSessionId:
          shiftTab === "SAME_TABLE"
            ? sessionId
            : shiftTargetSessionId || undefined,
        targetTableId:
          shiftTab === "OTHER_TABLE" ? shiftTargetTableId || undefined : undefined,
        targetSeatNumber:
          shiftTargetSeat == null ? null : Number(shiftTargetSeat),
      };

      const res = await employeeFetch("/api/orders/shift-item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        toast.error(json.message || "Failed to shift item");
        return;
      }

      const updatedSource = json.data?.sourceOrder;
      if (updatedSource) {
        const syncedCart = (updatedSource.items || []).length
          ? buildCartFromOrderItems(updatedSource.items)
          : [];
        syncCartIdSeqFromItems(cartIdSeq, syncedCart);
        setActiveOrder((prev) => ({ ...(prev || {}), ...updatedSource }));
        setCart(syncedCart);
        setKotCartFingerprint(getCartFingerprint(syncedCart));
      }

      // Always refresh sessionData so seat counts, releasedSeats, and activeOrders stay up to date
      if (sessionId) {
        try {
          const sessRes = await employeeFetch(
            `/api/sales/sessions?sessionId=${sessionId}`,
          );
          const sessJson = await sessRes.json();
          if (sessJson.success && sessJson.data) {
            setSessionData(sessJson.data);
          }
        } catch {
          /* ignore background refresh failure */
        }
      }

      if (shiftTab === "OTHER_TABLE" || shiftLinkOverflow) {
        loadFloorSnapshot({ silent: true });
      }

      toast.success(json.message || "Item shifted successfully");
      setShiftTargetItem(null);
    } catch {
      toast.error("Failed to shift item");
    } finally {
      setIsShiftingItem(false);
    }
  };

  const handleOpenAdjustSeatsModal = async () => {
    const currentEffective = Math.max(
      1,
      Number(sessionData?.effectiveSeatCount) ||
      Number(currentTableSnapshot?.seats) ||
      Number(sessionData?.guestCount) ||
      1,
    );
    const currentGuests = Math.max(1, Number(sessionData?.guestCount) || 1);
    setAdjustTableSeats(currentEffective);
    setAdjustGuestCount(currentGuests);
    setIsAdjustSeatsOpen(true);

    const data = await loadFloorSnapshot({ silent: true });
    const tbl = (data?.tables || []).find(
      (t) => String(t.id) === currentPrimaryTableId,
    );
    if (!sessionData?.effectiveSeatCount && tbl?.seats) {
      setAdjustTableSeats(Math.max(1, Number(tbl.seats)));
    }
  };

  const handleSaveAdjustSeats = async () => {
    if (!sessionId) return;
    const currentEffective = Math.max(
      1,
      Number(sessionData?.effectiveSeatCount) ||
      Number(currentTableSnapshot?.seats) ||
      Number(sessionData?.guestCount) ||
      1,
    );
    const currentGuests = Math.max(1, Number(sessionData?.guestCount) || 1);
    const nextEffective = Math.max(1, Math.floor(Number(adjustTableSeats) || 1));
    const nextGuests = Math.max(1, Math.floor(Number(adjustGuestCount) || 1));

    setIsSavingSeatAdjust(true);
    try {
      if (nextEffective !== currentEffective) {
        const res = await employeeFetch("/api/sales/sessions", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            action: "RECONFIGURE",
            effectiveSeatCount: nextEffective,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          toast.error(json.message || "Could not update table seats");
          return;
        }
      }

      if (nextGuests !== currentGuests) {
        const res = await employeeFetch("/api/sales/sessions", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            action: "UPDATE_GUESTS",
            guestCount: nextGuests,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          toast.error(json.message || "Could not update guest count");
          return;
        }
      }

      const sessRes = await employeeFetch(`/api/sales/sessions?sessionId=${sessionId}`);
      if (sessRes.ok) {
        const sessJson = await sessRes.json();
        if (sessJson.success && sessJson.data) {
          setSessionData(sessJson.data);
        }
      }
      await loadFloorSnapshot({ silent: true });
      toast.success("Table seats updated");
      setIsAdjustSeatsOpen(false);
    } catch {
      toast.error("Failed to update table seats");
    } finally {
      setIsSavingSeatAdjust(false);
    }
  };

  const handleOpenSeatNewCustomerModal = async () => {
    const cachedFree = Array.isArray(currentTableSnapshot?.freeSeats)
      ? currentTableSnapshot.freeSeats
      : [];
    const initialCount = cachedFree.length > 0 ? 1 : 0;
    setNewCustomerCount(initialCount);
    setNewCustomerSeats(cachedFree.slice(0, initialCount));
    setIsSeatNewCustomerOpen(true);

    const data = await loadFloorSnapshot({ silent: true });
    const tbl = (data?.tables || []).find(
      (t) => String(t.id) === currentPrimaryTableId,
    );
    const freshFree = Array.isArray(tbl?.freeSeats) ? tbl.freeSeats : [];
    setNewCustomerCount((prev) => {
      if (freshFree.length === 0) return 0;
      return prev > 0 ? Math.min(prev, freshFree.length) : 1;
    });
    setNewCustomerSeats((prev) => {
      if (freshFree.length === 0) return [];
      const nextCount = prev.length > 0 ? Math.min(prev.length, freshFree.length) : 1;
      return freshFree.slice(0, nextCount);
    });
  };

  const handleSeatNewCustomerFromOrder = async () => {
    const free = Array.isArray(currentTableSnapshot?.freeSeats)
      ? currentTableSnapshot.freeSeats
      : [];
    const count = Math.min(free.length, Math.max(0, Number(newCustomerCount) || 0));
    const seatsToClaim =
      count > 0 ? free.slice(0, count) : newCustomerSeats;
    if (!currentPrimaryTableId || seatsToClaim.length === 0) {
      toast.error("No empty seats selected.");
      return;
    }
    setIsSeatingNewCustomer(true);
    try {
      const res = await employeeFetch("/api/sales/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableId: currentPrimaryTableId,
          guestCount: seatsToClaim.length,
          allowSharedTable: true,
          selectedSeats: seatsToClaim,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data?._id) {
        toast.success("New order started on this table");
        setIsSeatNewCustomerOpen(false);
        router.push(`/sales/orders/${json.data._id}`);
      } else {
        toast.error(json.message || "Could not start new order");
      }
    } catch {
      toast.error("Network error");
    } finally {
      setIsSeatingNewCustomer(false);
    }
  };

  const handleOpenMoveOrderModal = async () => {
    if (!activeOrder?._id || !Array.isArray(activeOrder.items) || activeOrder.items.length === 0) {
      toast.error("Save or send the order to Kitchen first before moving it.");
      return;
    }
    setMoveTargetTableId("");
    setMoveTargetSessionId("");
    setMoveTargetSeat(1);
    setIsMoveOrderOpen(true);
    await loadFloorSnapshot();
  };

  const handleConfirmMoveOrder = async () => {
    if (!activeOrder?._id || !moveTargetTableId) {
      toast.error("Select a target table.");
      return;
    }
    const itemsToMove = (activeOrder.items || []).filter((it) => {
      const seatNo = normalizeCartSeatNumber(it.seatNumber);
      return !(
        isSeatSettled(activeOrder.paymentSplits, seatNo, activeOrder) ||
        isSeatReleased(activeOrder.releasedSeats, seatNo)
      );
    });
    if (itemsToMove.length === 0) {
      toast.error("No unsettled items left to move.");
      return;
    }

    setIsMovingOrder(true);
    try {
      // Whole-order move to an empty table or new shared session:
      // preserve every item's seat assignment and auto-release the old table.
      if (!moveTargetSessionId) {
        const res = await employeeFetch("/api/sales/sessions", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            action: "MOVE_TABLE",
            targetTableId: moveTargetTableId,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          toast.error(json.message || "Failed to move order");
          return;
        }
        const nextSessionId = json.data?.targetSessionId;
        toast.success(
          json.message || "Order moved with seats preserved",
        );
        setIsMoveOrderOpen(false);
        await loadFloorSnapshot({ silent: true });
        if (nextSessionId && String(nextSessionId) !== String(sessionId)) {
          router.push(`/sales/orders/${nextSessionId}`);
        }
        return;
      }

      let targetSessId = moveTargetSessionId || "";
      let lastResult = null;
      for (const item of itemsToMove) {
        const itemSeat = normalizeCartSeatNumber(item.seatNumber);
        const res = await employeeFetch("/api/orders/shift-item", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceOrderId: activeOrder._id,
            itemId: item._id || undefined,
            cartId: item.cartId || undefined,
            qtyToMove: Math.max(1, Number(item.qty) || 1),
            mode: "MOVE_TO_SESSION",
            targetTableId: moveTargetTableId,
            targetSessionId: targetSessId || undefined,
            targetSeatNumber: itemSeat == null ? null : itemSeat,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          toast.error(json.message || `Failed moving ${item.name || "item"}`);
          return;
        }
        lastResult = json.data || null;
        if (!targetSessId && lastResult?.targetSessionId) {
          targetSessId = String(lastResult.targetSessionId);
        }
      }

      toast.success(
        `Moved ${itemsToMove.length} item(s) to the selected order`,
      );
      setIsMoveOrderOpen(false);
      await loadFloorSnapshot({ silent: true });
      if (targetSessId && String(targetSessId) !== String(sessionId)) {
        router.push(`/sales/orders/${targetSessId}`);
      } else {
        const sessRes = await employeeFetch(`/api/sales/sessions?sessionId=${sessionId}`);
        if (sessRes.ok) {
          const sessJson = await sessRes.json();
          if (sessJson.success && sessJson.data) {
            setSessionData(sessJson.data);
          }
        }
      }
    } catch {
      toast.error("Failed to move order");
    } finally {
      setIsMovingOrder(false);
    }
  };

  const assignedEmployeeName = useMemo(() => {
    const emp = sessionData?.assignedEmployee;
    if (emp && typeof emp === "object") {
      const full = `${emp.firstName || ""} ${emp.lastName || ""}`.trim();
      return full || emp.name || "";
    }
    return (
      sessionData?.assignedEmployeeName ||
      activeOrder?.serverName ||
      serverName ||
      ""
    );
  }, [sessionData, activeOrder, serverName]);

  const handleOpenTransferModal = async () => {
    if (!hasTableSession || !sessionId) return;
    setTransferView("SELECT");
    setPendingTransferEmployee(null);
    setIsTransferModalOpen(true);
    setIsLoadingTransferCandidates(true);
    try {
      const [empRes, onlineRes] = await Promise.all([
        employeeFetch("/api/sales/employees"),
        employeeFetch("/api/sales/online"),
      ]);
      const [empJson, onlineJson] = await Promise.all([
        empRes.json(),
        onlineRes.json(),
      ]);
      const allEmployees =
        empRes.ok && empJson.success && Array.isArray(empJson.data)
          ? empJson.data
          : [];
      const onlineIds = new Set(
        (onlineRes.ok && onlineJson.success && Array.isArray(onlineJson.data?.online)
          ? onlineJson.data.online
          : []
        ).map((e) => String(e.id || e._id || "")),
      );
      const currentUserId = String(currentUser?._id || currentUser?.id || "");
      const assignedEmpId = String(
        sessionData?.assignedEmployee?._id ||
          sessionData?.assignedEmployee?.id ||
          sessionData?.assignedEmployee ||
          "",
      );
      const candidates = allEmployees.filter((emp) => {
        const id = String(emp.id || emp._id || "");
        if (!id) return false;
        if (id === currentUserId) return false;
        if (assignedEmpId && id === assignedEmpId) return false;
        return onlineIds.has(id);
      });
      setTransferCandidates(candidates);
    } catch {
      toast.error("Failed to load online staff");
      setTransferCandidates([]);
    } finally {
      setIsLoadingTransferCandidates(false);
    }
  };

  const handleConfirmTransferTable = async () => {
    if (!pendingTransferEmployee?.id || !sessionId) return;
    try {
      setIsTransferringTable(true);
      const res = await employeeFetch("/api/sales/sessions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          action: "TRANSFER",
          newEmployeeId: pendingTransferEmployee.id,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(json.message || "Table transferred successfully");
        setIsTransferModalOpen(false);
        setPendingTransferEmployee(null);
        setTransferView("SELECT");
        router.push("/sales/floor");
      } else {
        toast.error(json.message || "Failed to transfer table");
      }
    } catch {
      toast.error("Network error while transferring table");
    } finally {
      setIsTransferringTable(false);
    }
  };

  const goToTakeAwayHub = () => {
    router.push("/sales/take-away");
  };

  const goToStaffHub = () => {
    router.push("/sales/staff");
  };

  const goToFloor = () => {
    const floorId =
      persistSalesFloorId(sessionFloorIdRef.current) ||
      persistSalesFloorId(sessionData?.floorId) ||
      persistSalesFloorId(sessionData?.floor) ||
      persistSalesFloorId(activeOrder?.floor) ||
      persistSalesFloorId(
        typeof window !== "undefined"
          ? window.localStorage.getItem("sales-active-floor-id")
          : null,
      );
    if (floorId) {
      router.push(`/floor?floor=${encodeURIComponent(floorId)}`);
      return;
    }
    router.push("/floor");
  };

  const leaveAfterDirectPay = () => {
    sessionStorage.removeItem(directOrderStorageKey);
    setCart([]);
    setActiveOrder(null);
    setOrderStatus("Draft");
    setOrderNote("");
    if (isTakeAway) {
      goToTakeAwayHub();
      return;
    }
    if (isStaffOrder) {
      goToStaffHub();
      return;
    }
    goToFloor();
  };

  const handleReleaseTable = async (shouldRelease) => {
    persistSalesFloorId(
      sessionFloorIdRef.current || sessionData?.floorId || sessionData?.floor,
    );
    if (!shouldRelease || isNoSession) {
      setIsReleaseModalOpen(false);
      if (isDirectOrder) {
        leaveAfterDirectPay();
        return;
      }
      goToFloor();
      return;
    }
    try {
      setIsReleasingTable(true);
      const res = await fetch("/api/sales/sessions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, action: "RELEASE" }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("Table released.");
        setIsReleaseModalOpen(false);
        goToFloor();
      } else {
        toast.error(json.message || "Failed to release table.");
      }
    } catch (err) {
      toast.error("Failed to release table.");
    } finally {
      setIsReleasingTable(false);
    }
  };

  const handleClearOrder = () => {
    setCart([]);
    setOrderNote("");
    if (!isStaffOrder) setAppliedDiscount(null);
    if (isDirectOrder) {
      sessionStorage.removeItem(directOrderStorageKey);
      setActiveOrder(null);
      setOrderStatus("Draft");
      if (!isStaffOrder) {
        setGuestName("");
        setGuestPhone("");
        setGuestEmail("");
      } else if (!queryStaffId && !selectedStaffId) {
        setGuestName("");
      }
    }
    setIsClearOrderModalOpen(false);
  };

  const menuPanelWidth = panelLayout === "3" ? "flex-1 min-w-0" : "w-[65%]";
  const cartPanelWidth =
    panelLayout === "3" ? "w-[32%] min-w-[280px] max-w-[420px]" : "w-[35%]";

  const layoutSummaryLabel = (() => {
    const panels = panelLayout === "3" ? "3 panels" : "2 panels";
    return `${panels} · ${gridCols} columns`;
  })();

  const renderNavMenuButton = (className = "") => (
    <button
      type="button"
      onClick={openSalesNav}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-black bg-surface text-foreground shadow-sm hover:bg-surface-muted cursor-pointer ${className}`}
      aria-label="Open navigation menu"
      title="Open navigation menu"
    >
      <Menu className="h-4 w-4" />
    </button>
  );

  useEffect(() => {
    let active = true;
    fetch("/api/sales/pos-settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.success) return;
        setHideOptionQty(Boolean(json.data?.hideOptionQty));
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  const canToggleHideOptionQty = [
    "ADMIN",
    "SUPER ADMIN",
    "MANAGER",
    "MASTER TERMINAL",
    "MANAGER TERMINAL",
  ].includes(String(currentUser?.role || "").trim().toUpperCase());

  const handleToggleHideOptionQty = async () => {
    if (!canToggleHideOptionQty || savingHideOptionQty) return;
    const nextVal = !hideOptionQty;
    setSavingHideOptionQty(true);
    try {
      const res = await fetch("/api/sales/pos-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hideOptionQty: nextVal }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        const saved = Boolean(json.data?.hideOptionQty);
        setHideOptionQty(saved);
        toast.success(
          saved
            ? "Hide qty mode enabled for all staff"
            : "Hide qty mode disabled for all staff",
        );
      } else {
        toast.error(json.message || "Failed to update setting");
      }
    } catch {
      toast.error("Failed to update setting");
    } finally {
      setSavingHideOptionQty(false);
    }
  };

  const renderLayoutControls = () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-primary-border bg-primary text-primary-foreground shadow-sm hover:bg-primary-hover"
          title={`Layout options · ${layoutSummaryLabel}`}
          aria-label={`Layout options · ${layoutSummaryLabel}`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 border border-border bg-surface text-foreground">
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Screens
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => setPanelLayoutMode("2")}
          className={`font-semibold ${panelLayout === "2"
            ? "border border-primary-border bg-primary text-primary-foreground focus:bg-primary-hover focus:text-primary-foreground"
            : "text-foreground focus:bg-surface-muted focus:text-foreground"
            }`}
        >
          <Columns2 className="h-4 w-4" />
          2 panels
          {panelLayout === "2" ? (
            <Check className="ml-auto h-4 w-4" />
          ) : null}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => setPanelLayoutMode("3")}
          className={`font-semibold ${panelLayout === "3"
            ? "border border-primary-border bg-primary text-primary-foreground focus:bg-primary-hover focus:text-primary-foreground"
            : "text-foreground focus:bg-surface-muted focus:text-foreground"
            }`}
        >
          <Columns3 className="h-4 w-4" />
          3 panels
          {panelLayout === "3" ? (
            <Check className="ml-auto h-4 w-4" />
          ) : null}
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Product columns
        </DropdownMenuLabel>
        {[2, 3, 4].map((n) => (
          <DropdownMenuItem
            key={n}
            onClick={() => setGridCols(n)}
            className={`font-semibold ${gridCols === n
              ? "border border-primary-border bg-primary text-primary-foreground focus:bg-primary-hover focus:text-primary-foreground"
              : "text-foreground focus:bg-surface-muted focus:text-foreground"
              }`}
          >
            {n} columns
            {gridCols === n ? (
              <Check className="ml-auto h-4 w-4" />
            ) : null}
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Product cards
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => setHideProductImages((prev) => !prev)}
          className={`font-semibold ${!hideProductImages
            ? "border border-primary-border bg-primary text-primary-foreground focus:bg-primary-hover focus:text-primary-foreground"
            : "text-foreground focus:bg-surface-muted focus:text-foreground"
            }`}
        >
          {hideProductImages ? (
            <ImageIcon className="h-4 w-4" />
          ) : (
            <ImageOff className="h-4 w-4" />
          )}
          {hideProductImages ? "Show images" : "Hide images"}
          {!hideProductImages ? (
            <Check className="ml-auto h-4 w-4" />
          ) : null}
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Option modal prices
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => setHideOptionPrices((prev) => !prev)}
          className={`font-semibold ${hideOptionPrices
            ? "border border-primary-border bg-primary text-primary-foreground focus:bg-primary-hover focus:text-primary-foreground"
            : "text-foreground focus:bg-surface-muted focus:text-foreground"
            }`}
        >
          {hideOptionPrices ? (
            <Eye className="h-4 w-4" />
          ) : (
            <EyeOff className="h-4 w-4" />
          )}
          {hideOptionPrices ? "Show prices" : "Hide prices"}
          {hideOptionPrices ? (
            <Check className="ml-auto h-4 w-4" />
          ) : null}
        </DropdownMenuItem>

        {canToggleHideOptionQty ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Option modal qty
            </DropdownMenuLabel>
            <DropdownMenuItem
              disabled={savingHideOptionQty}
              onClick={handleToggleHideOptionQty}
              className={`font-semibold ${hideOptionQty
                ? "border border-primary-border bg-primary text-primary-foreground focus:bg-primary-hover focus:text-primary-foreground"
                : "text-foreground focus:bg-surface-muted focus:text-foreground"
                }`}
            >
              {savingHideOptionQty ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : hideOptionQty ? (
                <Eye className="h-4 w-4" />
              ) : (
                <EyeOff className="h-4 w-4" />
              )}
              {hideOptionQty ? "Show qty section" : "Hide qty section"}
              {hideOptionQty ? (
                <Check className="ml-auto h-4 w-4" />
              ) : null}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const renderCategoriesSidebar = () => (
    <div className="w-[250px] shrink-0 flex flex-col border-r border-border bg-surface">
      <div className="flex items-center gap-2 px-3 py-3 border-b border-border shrink-0">
        {renderNavMenuButton()}
        <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
          Categories
        </p>
      </div>
      <div className="flex-1 overflow-y-auto custom-scrollbar py-1">
        {categories.map((cat) => {
          const isActive = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`w-full px-3 py-5 text-left border-b border-secondary gap-2 items-center transition-colors border-l-4 ${isActive
                ? "border-l-orange-500 bg-primary-soft text-primary"
                : "border-l-transparent text-foreground hover:bg-surface-muted"
                }`}
            >
              <span className="text-[14px] font-bold leading-tight line-clamp-2">
                {cat}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const hasDayDiscountProducts = useMemo(() => {
    if (!Array.isArray(activeDayDiscounts) || activeDayDiscounts.length === 0) {
      return false;
    }
    return menuItems.some((p) =>
      Boolean(resolveProductDayDiscount(p, activeDayDiscounts)),
    );
  }, [menuItems, activeDayDiscounts]);

  const dayDiscountedProducts = useMemo(() => {
    if (!Array.isArray(activeDayDiscounts) || activeDayDiscounts.length === 0) {
      return [];
    }
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((p) => {
      if (!resolveProductDayDiscount(p, activeDayDiscounts)) return false;
      const matchesCategory =
        !useCategoryFilter ||
        activeCategory === "All" ||
        p.category?.name === activeCategory;
      const matchesSearch =
        !q ||
        p.name?.toLowerCase().includes(q) ||
        p.productCode?.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [menuItems, activeDayDiscounts, activeCategory, searchQuery, useCategoryFilter]);

  const filteredTodaySpecials = useMemo(() => {
    if (!Array.isArray(todaySpecials) || todaySpecials.length === 0) {
      return [];
    }
    const q = searchQuery.trim().toLowerCase();
    return todaySpecials.filter((s) => {
      if (!q) return true;
      return (
        s.name?.toLowerCase().includes(q) ||
        s.productCode?.toLowerCase().includes(q)
      );
    });
  }, [todaySpecials, searchQuery]);

  const activeHeadMapping = useMemo(() => {
    if (
      activeHead === "All" ||
      activeHead === "Offer" ||
      activeHead === DAY_DISCOUNT_HEAD ||
      activeHead === TODAY_SPECIAL_HEAD
    ) {
      return null;
    }
    return productHeads.find((h) => h.head?.name === activeHead) || null;
  }, [activeHead, productHeads, DAY_DISCOUNT_HEAD, TODAY_SPECIAL_HEAD]);

  const activeHeadCategories = useMemo(() => {
    if (!activeHeadMapping || !Array.isArray(activeHeadMapping.categories)) {
      return [];
    }
    const menuById = new Map(menuItems.map((p) => [String(p._id), p]));
    const result = [];
    const seen = new Set();
    for (const entry of activeHeadMapping.categories) {
      const catObj = entry?.category;
      if (!catObj) continue;
      const catId = String(catObj._id || catObj);
      const catName = catObj.name || "Category";
      if (String(catObj.status || "Active") === "Inactive") continue;
      const rawProductIds = Array.isArray(entry.products) ? entry.products : [];
      const products = rawProductIds
        .map((id) => menuById.get(String(id)))
        .filter(Boolean);
      if (products.length === 0) continue;
      if (seen.has(catId)) {
        const existing = result.find((r) => r.id === catId);
        if (existing) {
          const existingIds = new Set(existing.products.map((p) => String(p._id)));
          for (const p of products) {
            if (!existingIds.has(String(p._id))) {
              existing.products.push(p);
              existingIds.add(String(p._id));
            }
          }
        }
        continue;
      }
      seen.add(catId);
      result.push({
        id: catId,
        name: catName,
        products,
      });
    }
    return result;
  }, [activeHeadMapping, menuItems]);

  const selectedHeadCategory = useMemo(() => {
    if (!selectedHeadCategoryId) return null;
    return (
      activeHeadCategories.find(
        (c) => String(c.id) === String(selectedHeadCategoryId),
      ) || null
    );
  }, [activeHeadCategories, selectedHeadCategoryId]);

  const orderedHeads = useMemo(() => {
    const allHead = heads.find((h) => h._id === "all" || h.name === "All");
    const offerHead = heads.find(
      (h) => h._id === "offer" || String(h.name).toLowerCase() === "offer",
    );
    const middle = heads
      .filter(
        (h) =>
          h._id !== "all" &&
          h.name !== "All" &&
          h._id !== "offer" &&
          String(h.name).toLowerCase() !== "offer",
      )
      .sort((a, b) => {
        const orderA = Number(a?.displayOrder) || 0;
        const orderB = Number(b?.displayOrder) || 0;
        if (orderA > 0 && orderB > 0) return orderA - orderB;
        if (orderA > 0) return -1;
        if (orderB > 0) return 1;
        return String(a?.name || "").localeCompare(
          String(b?.name || ""),
          undefined,
          { numeric: true, sensitivity: "base" },
        );
      });
    return [
      ...(allHead ? [allHead] : []),
      ...middle,
      ...(offerHead ? [offerHead] : []),
    ];
  }, [heads]);

  const renderHeadsChips = () => (
    <div className="flex items-center gap-2.5 px-3 py-2 bg-surface border-b border-border shrink-0 overflow-x-auto custom-scrollbar">
      {orderedHeads.map((head) => {
        const isActive = activeHead === head.name;
        const imageUrl = head.image?.url;
        return (
          <button
            key={head._id}
            type="button"
            onClick={() => {
              setActiveHead(head.name);
              setSelectedHeadCategoryId(null);
            }}
            className={`relative flex flex-col items-center justify-start h-[90px] min-w-[20px] shrink-0 rounded-lg transition-all border px-2 pt-2 pb-1.5 ${isActive
              ? "border-primary-border shadow-sm ring-2 ring-primary bg-primary-soft text-foreground"
              : "border-border bg-surface-muted text-foreground hover:bg-surface-muted hover:border-border"
              }`}
          >
            {imageUrl ? (
              <span className="relative block w-[68px] h-[44px] rounded-md overflow-hidden shrink-0">
                <Image
                  src={imageUrl}
                  alt=""
                  fill
                  sizes="68px"
                  className="object-contain"
                />
              </span>
            ) : (
              <span className="flex items-center justify-center w-[68px] h-[44px] shrink-0">
                {getHeadIcon(head.name)}
              </span>
            )}
            <span className="mt-1.5 flex w-full flex-1 items-center justify-center px-0.5 max-w-20 text-[10px] font-black uppercase tracking-wide text-center leading-tight line-clamp-2">
              {head.name}
            </span>
          </button>
        );
      })}
      {hasDayDiscountProducts ? (
        <button
          type="button"
          onClick={() => {
            setActiveHead(DAY_DISCOUNT_HEAD);
            setSelectedHeadCategoryId(null);
          }}
          className={`flex flex-col items-center justify-start h-[96px] shrink-0 min-w-[96px] rounded-lg transition-all border px-2 pt-2 pb-1.5 ${activeHead === DAY_DISCOUNT_HEAD
            ? "border-emerald-600 shadow-sm ring-2 ring-emerald-600 bg-emerald-50 text-emerald-800"
            : "border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-300"
            }`}
        >
          <span className="flex items-center justify-center w-[68px] h-[44px] shrink-0">
            <Percent className="w-5 h-5 text-emerald-700" />
          </span>
          <span className="mt-1.5 flex w-full flex-1 items-center justify-center px-0.5 text-[10.5px] font-black uppercase tracking-wide text-center leading-tight line-clamp-2">
            {dayDiscountContext?.weekday || "Today"}
          </span>
        </button>
      ) : null}
      {todaySpecials.length > 0 ? (
        <button
          type="button"
          onClick={() => {
            setActiveHead(TODAY_SPECIAL_HEAD);
            setSelectedHeadCategoryId(null);
          }}
          className={`flex flex-col items-center justify-start h-[96px] shrink-0 min-w-[96px] rounded-lg transition-all border px-2 pt-2 pb-1.5 ${activeHead === TODAY_SPECIAL_HEAD
            ? "border-rose-600 shadow-sm ring-2 ring-rose-600 bg-rose-50 text-rose-800"
            : "border-rose-200 bg-rose-50/60 text-rose-800 hover:bg-rose-100 hover:border-rose-300"
            }`}
        >
          <span className="flex items-center justify-center w-[68px] h-[44px] shrink-0">
            <Sparkles className="w-5 h-5 text-rose-700" />
          </span>
          <span className="mt-1 flex w-20 flex-1 items-center justify-center text-[10.5px] font-black uppercase tracking-wide text-center leading-tight line-clamp-2">
            Today Special
          </span>
        </button>
      ) : null}
    </div>
  );

  const renderOfferCard = (offer) => {
    const basePrice = Number(offer.price) || 0;
    const taxAmount = calculateOfferTax(offer, basePrice);
    const totalPrice =
      Number(offer.totalPrice) > 0
        ? Number(offer.totalPrice)
        : basePrice + taxAmount;
    const hasOptions = offerNeedsOptions(offer);
    const imageUrl = hideProductImages ? null : offer.image?.url || null;
    const theme = getTileTheme(offer._id || offer.name);

    return (
      <button
        key={offer._id}
        type="button"
        onClick={() => addOfferFromList(offer)}
        className={`relative flex flex-col items-stretch overflow-hidden rounded border-2 text-left shadow-sm transition-colors ${theme.bg}`}
      >
        {imageUrl ? (
          <span className="relative block w-full aspect-[16/11] shrink-0 bg-surface-muted border-b border-border">
            <Image
              src={imageUrl}
              alt=""
              fill
              sizes="(max-width: 768px) 50vw, 25vw"
              className="object-contain p-1"
            />
          </span>
        ) : null}
        <span
          className={`absolute top-1.5 left-1.5 z-10 text-[10px] font-black uppercase tracking-wide rounded px-1.5 py-0.5 ${theme.code}`}
        >
          Offer
        </span>
        <div
          className={`flex flex-1 flex-col items-center justify-center ${imageUrl ? "" : "min-h-[96px] pt-7"
            }`}
        >
          <span className="w-full px-2.5 py-2 text-[13px] font-extrabold text-foreground text-center leading-snug line-clamp-2">
            {offer.name}
          </span>
          <div className="mt-auto grid w-full grid-cols-2 gap-0 border-t border-border">
            <span className="flex min-w-0 items-center justify-center bg-sky-700 px-2 py-2 text-sm font-black tabular-nums text-white">
              ${totalPrice.toFixed(2)}
            </span>
            {hasOptions ? (
              <span className="flex min-w-0 items-center justify-center bg-destructive px-2 py-2 text-xs font-bold text-white">
                Options
              </span>
            ) : (
              <span className="flex min-w-0 items-center justify-center bg-primary px-2 py-2 text-xs font-bold text-white">
                Add
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  const renderProductCard = (product) => {
    const hasOptions = productNeedsOptions(product);
    const isAvailable = product.inStock !== false;
    const basePrice =
      product.variants && product.variants.length > 0
        ? product.variants[0].price
        : product.price || 0;
    const dayRule = resolveProductDayDiscount(product, activeDayDiscounts);
    const dayDiscAmt = dayRule ? calcDayDiscountAmount(basePrice, dayRule) : 0;
    const discountedBasePrice = Math.max(0, Number(basePrice) - dayDiscAmt);
    const hasDayDiscount = Boolean(dayRule && dayDiscAmt > 0);
    const imageUrl = hideProductImages ? null : product.salesImage?.url || null;
    const onAdd = () =>
      hasOptions ? handleOpenOptions(product) : addToCart(product);
    const theme = getTileTheme(product._id || product.name);
    const code = String(product.productCode || "").trim();

    return (
      <button
        key={product._id}
        type="button"
        disabled={!isAvailable}
        onClick={onAdd}
        className={`relative flex flex-col justify-between overflow-hidden rounded border-2 text-left shadow-sm transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${theme.bg}`}
      >
        {imageUrl ? (
          <span className="relative block w-full aspect-[16/10] shrink-0 bg-surface-muted border-b border-border">
            <Image
              src={imageUrl}
              alt=""
              fill
              sizes="(max-width: 768px) 50vw, 25vw"
              className="object-cover"
            />
          </span>
        ) : null}
        {!isAvailable ? (
          <span className="absolute top-1.5 right-1.5 z-10 text-[10px] font-black bg-destructive text-white rounded px-1.5 py-0.5">
            Out
          </span>
        ) : hasDayDiscount ? (
          <span className="absolute top-1.5 right-1.5 z-10 rounded-full border border-border bg-surface/95 px-2 py-0.5 text-[10px] font-black text-foreground shadow-xs">
            {formatDayDiscountBadge(dayRule)}
          </span>
        ) : null}
        <div
          className={`flex flex-1 flex-col items-start justify-center ${imageUrl ? "" : "min-h-[96px]"
            }`}
        >
          <span className="inline-flex w-full items-center gap-1.5 px-2.5 py-3 text-[13px] font-extrabold text-foreground text-left leading-snug line-clamp-2">
            {code ? (
              <span className="shrink-0 text-white bg-primary border rounded-md px-1 py-0.5 text-[11px]">
                {code}
              </span>
            ) : null}
            <span className="min-w-0 flex-1">{product.name}</span>
            {/* {hasDayDiscount ? (
              <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                {dayRule.dayOfWeek}
              </span>
            ) : null} */}
          </span>
          <div className="mt-auto grid w-full grid-cols-2 gap-0 border-t border-border">
            <span className="flex min-w-0 flex-col items-center justify-center bg-primary border border-border px-2 py-2.5 text-sm font-black tabular-nums text-white">
              <span>${Number(hasDayDiscount ? discountedBasePrice : basePrice).toFixed(2)}</span>
              {hasDayDiscount ? (
                <span className="text-[10px] font-semibold line-through opacity-80">
                  ${Number(basePrice).toFixed(2)}
                </span>
              ) : null}
            </span>
            {hasOptions ? (
              <span className="flex min-w-0 items-center justify-center bg-destructive border border-border px-2 py-2 text-xs font-bold text-white">
                Options
              </span>
            ) : (
              <span className="flex min-w-0 items-center justify-center bg-primary px-2 py-2 text-xs font-bold text-white">
                Add
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  const renderTodaySpecialCard = (special) => {
    const product = {
      ...special,
      isTodaySpecial: true,
      category: { name: "Today Special" },
    };
    const hasOptions = productNeedsOptions(product);
    const isAvailable = product.inStock !== false;
    const basePrice =
      product.variants && product.variants.length > 0
        ? product.variants[0].price
        : product.price || 0;
    const onAdd = () =>
      hasOptions ? handleOpenOptions(product) : addToCart(product);
    const code = String(product.productCode || "").trim();

    return (
      <button
        key={product._id}
        type="button"
        disabled={!isAvailable}
        onClick={onAdd}
        className="relative flex min-h-[100px] flex-col justify-between overflow-hidden rounded border-2 border-border bg-surface text-left shadow-sm transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-45"
      >
        <div className="flex w-full items-center justify-between gap-1.5 px-2.5 pt-2">
          <span className="inline-flex items-center gap-1 rounded border border-primary-border bg-primary-soft px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-foreground">
            <Sparkles className="h-2.5 w-2.5" />
            Today Special
          </span>
          {!isAvailable ? (
            <span className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-black text-destructive-foreground">
              Out
            </span>
          ) : product.productType ? (
            <span className="rounded border border-border bg-surface-muted px-1.5 py-0.5 text-[10px] font-bold uppercase text-foreground">
              {product.productType}
            </span>
          ) : null}
        </div>

        <div className="flex w-full flex-1 flex-col items-start justify-center">
          <span className="inline-flex w-full items-center gap-1.5 px-2.5 py-2.5 text-[13px] font-extrabold leading-snug text-foreground line-clamp-2">
            {code ? (
              <span className="shrink-0 rounded-md border border-primary-border bg-primary px-1 py-0.5 text-[11px] text-primary-foreground">
                {code}
              </span>
            ) : null}
            <span className="min-w-0 flex-1">{product.name}</span>
          </span>
          <div className="mt-auto grid w-full grid-cols-2 gap-0 border-t border-border">
            <span className="flex min-w-0 items-center justify-center bg-primary border border-border px-2 py-2.5 text-sm font-black tabular-nums text-primary-foreground">
              ${Number(basePrice).toFixed(2)}
            </span>
            {hasOptions ? (
              <span className="flex min-w-0 items-center justify-center bg-destructive border border-border px-2 py-2 text-xs font-bold text-destructive-foreground">
                Options
              </span>
            ) : (
              <span className="flex min-w-0 items-center justify-center bg-primary border border-border px-2 py-2 text-xs font-bold text-primary-foreground">
                Add
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  const renderHeadCategoryCard = (cat) => {
    const productCount = cat.products.length;
    const theme = getTileTheme(cat.id || cat.name);
    return (
      <button
        key={cat.id}
        type="button"
        onClick={() => setSelectedHeadCategoryId(cat.id)}
        className={`group flex min-h-[88px] items-center justify-between gap-3 rounded-lg border-2 px-4 py-3 text-left shadow-sm transition-all ${theme.bg}`}
      >
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-extrabold text-foreground leading-snug line-clamp-2">
            {cat.name}
          </p>
          <p className="mt-1 text-xs font-bold text-muted-foreground">
            {productCount} {productCount === 1 ? "Product" : "Products"}
          </p>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-foreground transition-transform group-hover:translate-x-0.5">
          <ChevronRight className="h-4 w-4" />
        </span>
      </button>
    );
  };

  const renderMenuItems = () => {
    // Global search: always search across all products regardless of active head or category
    if (hasSearchQuery) {
      if (filteredProducts.length === 0) {
        return (
          <p className="col-span-full text-sm text-muted-foreground text-center py-10">
            No products found matching &ldquo;{searchQuery.trim()}&rdquo;.
          </p>
        );
      }
      return filteredProducts.map((product) => renderProductCard(product));
    }
    if (activeHead === TODAY_SPECIAL_HEAD) {
      if (filteredTodaySpecials.length === 0) {
        return (
          <p className="col-span-full text-sm text-muted-foreground text-center py-10">
            No Today Special products found.
          </p>
        );
      }
      return filteredTodaySpecials.map((special) =>
        renderTodaySpecialCard(special),
      );
    }
    if (activeHead === DAY_DISCOUNT_HEAD) {
      if (dayDiscountedProducts.length === 0) {
        return (
          <p className="col-span-full text-sm text-muted-foreground text-center py-10">
            No discounted products found.
          </p>
        );
      }
      return dayDiscountedProducts.map((product) => renderProductCard(product));
    }
    if (activeHead === "Offer") {
      if (filteredOffers.length === 0) {
        return (
          <p className="col-span-full text-sm text-muted-foreground text-center py-10">
            No active offers available.
          </p>
        );
      }
      return filteredOffers.map((offer) => renderOfferCard(offer));
    }
    // Food head drilldown: show connected categories as cards first, then selected category's products
    if (activeHead !== "All") {
      if (!selectedHeadCategory) {
        if (activeHeadCategories.length === 0) {
          return (
            <p className="col-span-full text-sm text-muted-foreground text-center py-10">
              No categories linked to {activeHead}.
            </p>
          );
        }
        return activeHeadCategories.map((cat) => renderHeadCategoryCard(cat));
      }
      const categoryProducts = sortMenuProducts(selectedHeadCategory.products);
      return (
        <>
          <div className="col-span-full flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2">
            <button
              type="button"
              onClick={() => setSelectedHeadCategoryId(null)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-muted px-3 py-1.5 text-xs font-extrabold text-foreground transition-colors hover:bg-surface"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Categories</span>
            </button>
            <div className="flex min-w-0 items-center gap-2 text-right">
              <span className="truncate text-sm font-extrabold text-foreground">
                {selectedHeadCategory.name}
              </span>
              <span className="shrink-0 rounded-md border border-border bg-surface-muted px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                {categoryProducts.length}{" "}
                {categoryProducts.length === 1 ? "Product" : "Products"}
              </span>
            </div>
          </div>
          {categoryProducts.length === 0 ? (
            <p className="col-span-full text-sm text-muted-foreground text-center py-10">
              No products found.
            </p>
          ) : (
            categoryProducts.map((product) => renderProductCard(product))
          )}
        </>
      );
    }
    if (filteredProducts.length === 0) {
      return (
        <p className="col-span-full text-sm text-muted-foreground text-center py-10">
          No products found.
        </p>
      );
    }
    return filteredProducts.map((product) => renderProductCard(product));
  };

  if (isLoading) {
    return (
      <CreateOrderSkeleton panelLayout={panelLayout} gridCols={gridCols} />
    );
  }

  return (
    <div className="flex flex-col h-full w-full bg-surface-muted font-sans overflow-hidden border border-border rounded-xl shadow-sm">
      {/* SPLIT PANELS */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* CATEGORIES SIDEBAR (3-PANEL) */}
        {panelLayout === "3" ? renderCategoriesSidebar() : null}

        {/* MENU PANEL */}
        <div
          className={`${menuPanelWidth} flex flex-col border-r border-border bg-surface-muted`}
        >
          {/* MENU HEADER */}
          <div className="flex flex-col gap-2 px-4 py-3 bg-surface border-b border-border shrink-0">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {panelLayout !== "3" ? renderNavMenuButton() : null}
                {isTakeAway ? (
                  <button
                    type="button"
                    onClick={goToTakeAwayHub}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-foreground hover:bg-surface-muted"
                    aria-label="Back to takeaway orders"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                ) : null}
                {isStaffOrder ? (
                  <button
                    type="button"
                    onClick={goToStaffHub}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border text-foreground hover:bg-surface-muted"
                    aria-label="Back to staff orders"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                ) : null}
                <div className="min-w-0">
                  <h2 className="text-[17px] font-black text-foreground">
                    Create Order For
                  </h2>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                    <span className="truncate">
                      {isTakeAway
                        ? "Takeaway Customer"
                        : isStaffOrder
                          ? guestName
                            ? `Staff · ${guestName}`
                            : "Staff Order"
                          : isLegacyNew
                            ? guestTable
                              ? `${guestTable} . Takeaway`
                              : "Takeaway"
                            : getDisplayTableNo() || "Loading table..."}
                    </span>
                    {hasTableSession && assignedEmployeeName ? (
                      <span
                        className="inline-flex items-center gap-1 rounded border border-border bg-surface-muted px-2 py-0.5 text-[13px] font-bold text-foreground shrink-0"
                        title="Current assigned employee"
                      >
                        <User className="h-4 w-4 shrink-0" />
                        <span>{assignedEmployeeName}</span>
                      </span>
                    ) : null}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {hasTableSession && tableActiveSessions.length > 1 && (
                  <div
                    className="flex items-center gap-1 rounded-lg border border-border bg-surface-muted p-0.5"
                    role="tablist"
                    aria-label="Orders on this table"
                  >
                    {tableActiveSessions.map((sess, idx) => {
                      const isCurrent = String(sess.id) === String(sessionId);
                      return (
                        <button
                          key={String(sess.id)}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          onClick={() => {
                            if (!isCurrent) handleSwitchTableSession(sess.id);
                          }}
                          className={`rounded-md px-5 border py-2 text-[13px] font-extrabold transition-colors whitespace-nowrap ${isCurrent
                            ? "bg-primary text-white shadow-xs px-5"
                            : "text-foreground hover:bg-surface-muted px-5"
                            }`}
                          title={
                            sess.orderNumber
                              ? `Switch to Party ${idx + 1} (#${sess.orderNumber})`
                              : `Switch to Party ${idx + 1}`
                          }
                        >
                          P{idx + 1}
                          {sess.orderNumber ? ` · #${sess.orderNumber}` : ""}
                        </button>
                      );
                    })}
                  </div>
                )}
                {hasTableSession && (
                  <button
                    type="button"
                    onClick={handleOpenAdjustSeatsModal}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-extrabold text-foreground hover:bg-surface-muted"
                    title="Adjust table total seats and guests"
                  >
                    <Settings2 className="h-3.5 w-3.5 text-foreground" />
                    <span className="hidden sm:inline">Adjust Seats</span>
                    <span className="rounded bg-primary text-white border px-1.5 py-0.5 text-[11px] font-black">
                      {sessionData?.effectiveSeatCount ||
                        currentTableSnapshot?.seats ||
                        sessionData?.guestCount ||
                        0}
                    </span>
                  </button>
                )}
                {hasTableSession && (
                  <button
                    type="button"
                    onClick={handleOpenTransferModal}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-2 text-sm font-extrabold text-foreground hover:bg-surface-muted"
                    title="Transfer this table order to another online employee"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5 text-foreground" />
                    <span className="hidden sm:inline">Transfer Order</span>
                  </button>
                )}
                {hasTableSession && (
                  <button
                    type="button"
                    onClick={handleOpenSeatNewCustomerModal}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500 bg-emerald-500 px-2.5 py-2 text-sm font-extrabold text-white"
                    title="Start a new separate order on empty seat(s) at this table"
                  >
                    <UserPlus className="h-3.5 w-3.5 " />
                    <span className="hidden sm:inline">New Order</span>
                  </button>
                )}
                {renderLayoutControls()}
              </div>
            </div>
          </div>

          {/* Search (+ sort & category dropdown in 2-PANEL) */}
          <div className="flex items-center gap-2 px-3 py-2.5 bg-surface border-b border-border shrink-0">
            <div className="relative w-full min-w-0">
              <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-black" />
              <Input
                placeholder="Search menu items..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-9 h-10 bg-surface-muted border-border rounded-lg text-sm font-semibold focus-visible:ring-ring"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-surface hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className={`h-10 w-10 shrink-0 rounded-lg border-border ${productSortOrder !== "default"
                    ? "bg-primary-soft border-primary/60 text-primary"
                    : "bg-surface-muted text-foreground hover:bg-surface-muted"
                    }`}
                  title="Sort products"
                  aria-label="Sort products"
                >
                  <ArrowUpDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 bg-surface">
                <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Sort Products
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => setProductSortOrder("default")}
                  className="flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>Default Order</span>
                  {productSortOrder === "default" ? (
                    <Check className="h-4 w-4 text-primary" />
                  ) : null}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setProductSortOrder("newest")}
                  className="flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>Newest First</span>
                  {productSortOrder === "newest" ? (
                    <Check className="h-4 w-4 text-primary" />
                  ) : null}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setProductSortOrder("asc")}
                  className="flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>Ascending (A → Z)</span>
                  {productSortOrder === "asc" ? (
                    <Check className="h-4 w-4 text-primary" />
                  ) : null}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setProductSortOrder("desc")}
                  className="flex items-center justify-between font-medium cursor-pointer"
                >
                  <span>Descending (Z → A)</span>
                  {productSortOrder === "desc" ? (
                    <Check className="h-4 w-4 text-primary" />
                  ) : null}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {useCategoryNav ? (
              <div className="w-56 shrink-0">
                <Select
                  value={activeCategory}
                  onValueChange={setActiveCategory}
                >
                  <SelectTrigger className="w-full h-10 border-border rounded-lg font-bold text-foreground focus:ring-ring">
                    <SelectValue placeholder="Select a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((cat) => (
                      <SelectItem
                        key={cat}
                        value={cat}
                        className="font-semibold text-foreground"
                      >
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          {/* Heads under search (2 + 3 panel) — images shown by default when available */}
          {useHeadsNav ? renderHeadsChips() : null}

          <div className="flex-1 bg-surface-muted overflow-y-auto custom-scrollbar">
            <div className={productGridClass}>{renderMenuItems()}</div>
          </div>
        </div>

        {/* RIGHT PANEL (LIVE CART) */}
        <div className={`${cartPanelWidth} flex flex-col bg-surface`}>
          <div className="p-4 border-b border-border bg-surface shrink-0 flex items-center justify-between">
            <div className="flex items-center gap-2 pb-px">
              <div className="relative">
                <ShoppingCart className="w-5 h-5 text-foreground" />
                {cart.length > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 border flex items-center justify-center rounded-full bg-primary text-primary-foreground text-[10px] font-bold leading-none">
                    {cart.reduce((sum, item) => sum + item.qty, 0)}
                  </span>
                )}
              </div>
              <h2 className="text-[17px] font-black text-foreground">
                Order{" "}
                {activeOrder?.orderNumber ? `#${activeOrder.orderNumber}` : ""}
              </h2>
              {isSwitchingSession && (
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              )}
              {isPaid && (
                <span className="ml-1.5 px-2 py-0.5 text-[11px] font-black rounded-md bg-emerald-100 text-emerald-800 tracking-wide">
                  PAID
                </span>
              )}
            </div>
            {!(isPaid && hasTableSession) && (
              <div className="flex items-center gap-2">
                {hasTableSession && activeOrder?._id && cart.length > 0 && (
                  <button
                    type="button"
                    onClick={handleOpenMoveOrderModal}
                    className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                    title="Move entire order to another table or party"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>Move Order</span>
                  </button>
                )}
                <button
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                  onClick={() => setIsClearOrderModalOpen(true)}
                  disabled={cart.length === 0}
                >
                  Clear All
                </button>
              </div>
            )}
          </div>
          <div className="flex-1 bg-surface-muted overflow-y-auto custom-scrollbar">
            <div className="p-3 space-y-3">
              {isStaffOrder && guestName ? (
                <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5">
                  <User className="h-4 w-4 shrink-0 text-indigo-600" />
                  <div className="min-w-0">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                      Staff member
                    </p>
                    <p className="truncate text-sm font-extrabold text-indigo-950">
                      {guestName}
                    </p>
                  </div>
                </div>
              ) : null}

              {hasTableSession && sessionSeatNumbers.length > 0 ? (
                <div className="space-y-2">
                  {(() => {
                    const mainTableName = String(
                      sessionData?.tableNumber ||
                        sessionData?.tableNumbers ||
                        activeOrder?.tableNo ||
                        "",
                    ).trim();
                    const tableHeading = mainTableName
                      ? /^table\b/i.test(mainTableName)
                        ? mainTableName
                        : `Table ${mainTableName}`
                      : formatSeatAccordionLabel(null);
                    return [
                      {
                        seatNumber: null,
                        label: formatSeatAccordionLabel(null),
                        displayLabel: tableHeading,
                      },
                      ...sessionSeatNumbers.map((n) => {
                        const seatLabel = formatSeatAccordionLabel(n);
                        return {
                          seatNumber: n,
                          label: seatLabel,
                          displayLabel: seatLabel,
                        };
                      }),
                    ];
                  })().map((section) => {
                    const seatKey = section.label;
                    const isOpen = !collapsedSeatKeys.has(seatKey);
                    const isActiveSeat =
                      normalizeCartSeatNumber(activeSeatNumber) ===
                      normalizeCartSeatNumber(section.seatNumber);
                    const selectThisSeat = () =>
                      setActiveSeatNumber(
                        normalizeCartSeatNumber(section.seatNumber),
                      );
                    const toggleSeatAccordion = () => {
                      selectThisSeat();
                      setCollapsedSeatKeys((prev) => {
                        const next = new Set(prev);
                        if (next.has(seatKey)) {
                          next.delete(seatKey);
                        } else {
                          next.add(seatKey);
                        }
                        return next;
                      });
                    };
                    const style = getSeatAccordionStyle(section.seatNumber);
                    const sectionItems = cart.filter(
                      (i) =>
                        normalizeCartSeatNumber(i.seatNumber) ===
                        normalizeCartSeatNumber(section.seatNumber),
                    );
                    const sectionQty = sectionItems.reduce(
                      (s, i) => s + (Number(i.qty) || 0),
                      0,
                    );
                    const seatSettled = isSeatSettled(
                      activeOrder?.paymentSplits,
                      section.seatNumber,
                      activeOrder,
                    );
                    const seatReleased = isSeatReleased(
                      activeOrder?.releasedSeats,
                      section.seatNumber,
                    );
                    // After re-order on a released seat, remaining due reopens Pay.
                    const showReleasedBadge = seatReleased && seatSettled;
                    const canPayThisSeat =
                      canPay && sectionQty > 0 && !seatSettled;
                    const canReleaseThisSeat =
                      canCollectPayment &&
                      hasTableSession &&
                      seatSettled &&
                      !seatReleased;
                    return (
                      <div
                        key={section.label}
                        onClick={selectThisSeat}
                        className={`rounded-xl overflow-hidden transition-all ${
                          isActiveSeat
                            ? "seat-accordion-active border-2 border-primary ring-2 ring-primary/25 shadow-md"
                            : "border border-border shadow-sm"
                        }`}
                      >
                        <div
                          className={`seat-accordion-header flex items-center justify-between gap-2 px-3.5 py-2.5 transition-colors ${style.header} ${
                            isActiveSeat ? "seat-accordion-header-active" : ""
                          }`}
                        >
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={toggleSeatAccordion}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                toggleSeatAccordion();
                              }
                            }}
                            aria-expanded={isOpen}
                            className="seat-accordion-trigger min-w-0 flex-1 flex items-center justify-between gap-2 text-left cursor-pointer"
                          >
                            <span className="inline-flex items-center flex-wrap gap-1.5 text-sm font-black tracking-wide">
                             {section.displayLabel}
                              {isActiveSeat ? (
                                <span className="seat-active-pill rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-black leading-none shadow-sm">
                                  Active
                                </span>
                              ) : null}
                              {showReleasedBadge ? (
                                <span className="ml-1 text-[10px] font-extrabold uppercase tracking-wider opacity-90">
                                  Released
                                </span>
                              ) : seatSettled ? (
                                <span className="ml-1 text-[10px] font-extrabold uppercase tracking-wider opacity-90">
                                  Paid
                                </span>
                              ) : null}
                            </span>
                            <span className="flex items-center gap-2 shrink-0">
                              {sectionQty > 0 ? (
                                <span
                                  className={`min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-black flex items-center justify-center ${style.badge}`}
                                >
                                  {sectionQty}
                                </span>
                              ) : null}
                              <ChevronDown
                                className={`w-5 h-5 opacity-90 transition-transform duration-300 ease-in-out ${
                                  isOpen ? "rotate-180" : "rotate-0"
                                }`}
                              />
                            </span>
                          </div>
                          {canPayThisSeat ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSeatPayment(section.seatNumber);
                              }}
                              className="shrink-0 rounded-xl bg-surface px-4 py-2.5 text-xs font-black uppercase tracking-wide text-emerald-700 shadow-md hover:bg-emerald-50"
                            >
                              Pay
                            </button>
                          ) : canReleaseThisSeat ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSeatReleaseTarget({
                                  seatNumber: section.seatNumber,
                                  label: section.displayLabel,
                                });
                              }}
                              className="shrink-0 rounded-xl bg-surface px-4 py-2.5 text-xs font-black uppercase tracking-wide text-primary shadow-md hover:bg-primary-soft"
                            >
                              Release
                            </button>
                          ) : null}
                        </div>
                        <div
                          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
                            isOpen
                              ? "grid-rows-[1fr] opacity-100"
                              : "grid-rows-[0fr] opacity-0"
                          }`}
                          aria-hidden={!isOpen}
                        >
                          <div className="overflow-hidden">
                            <div className="bg-surface-muted p-2.5 space-y-2">
                              {sectionItems.length === 0 ? (
                                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground px-3">
                                  <p className="font-bold text-sm text-foreground">
                                    No items added
                                  </p>
                                  <p className="text-xs font-semibold mt-1 text-center">
                                    Tap a menu item to add to{" "}
                                    Table {section.displayLabel}.
                                  </p>
                                </div>
                              ) : (
                                groupOrderItemsForDisplay(sectionItems).map(
                                  (entry, idx) =>
                                    entry.type === "group"
                                      ? renderGroupedCartCard(entry)
                                      : renderCartItemCard(entry.item, idx),
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : cart.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <p className="font-bold text-sm text-foreground">
                    No items added
                  </p>
                  <p className="text-xs font-semibold mt-1">
                    Tap a menu item to begin order.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {groupOrderItemsForDisplay(cart).map((entry, idx) =>
                    entry.type === "group"
                      ? renderGroupedCartCard(entry)
                      : renderCartItemCard(entry.item, idx),
                  )}
                </div>
              )}

              {/* {cart.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="h-px bg-surface-muted" />
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                      Order Notes
                    </label>
                    <textarea
                      value={orderNote}
                      onChange={(e) => setOrderNote(e.target.value)}
                      placeholder="e.g. Nut allergy..."
                      className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none shadow-sm"
                      rows={2}
                    />
                  </div>
                </div>
              )} */}
            </div>
          </div>

          <div className="px-4 pt-3 pb-4 border-t border-border bg-surface shrink-0 shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
            <div className="space-y-1 mb-3">
              <div className="flex justify-between text-sm font-semibold text-muted-foreground">
                <span>Subtotal</span>
                <span className="text-foreground">
                  ${(hasSentKot ? billingSubtotal : subtotal).toFixed(2)}
                </span>
              </div>
              {(hasSentKot ? billingDiscount : discountAmount) > 0 && (
                <div className="flex justify-between text-sm font-semibold text-green-600">
                  <span>
                    {(() => {
                      const curDisc = hasSentKot
                        ? billingDiscount
                        : discountAmount;
                      const curSub = hasSentKot ? billingSubtotal : subtotal;
                      const curPct =
                        curSub > 0 && curDisc > 0
                          ? Math.round((curDisc / curSub) * 1000) / 10
                          : null;
                      if (curPct != null && curPct > 0) {
                        return `Discount (${curPct}%)`;
                      }
                      if (curDisc > 0) {
                        return `Discount ($${curDisc.toFixed(2)})`;
                      }
                      return "Discount";
                    })()}
                  </span>
                  <span>
                    -$
                    {(hasSentKot ? billingDiscount : discountAmount).toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-sm font-semibold text-muted-foreground">
                <span>
                  {(() => {
                    const curTax = hasSentKot ? billingTaxTotal : totalTax;
                    const curSub = hasSentKot ? billingSubtotal : subtotal;
                    const curDisc = hasSentKot
                      ? billingDiscount
                      : discountAmount;
                    const taxable = Math.max(0, curSub - curDisc);
                    const rate =
                      taxable > 0 && curTax > 0
                        ? Math.round((curTax / taxable) * 1000) / 10
                        : null;
                    return rate != null && rate > 0 ? `HST (${rate}%)` : "HST";
                  })()}
                </span>
                <span className="text-foreground">
                  ${(hasSentKot ? billingTaxTotal : totalTax).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t border-border">
                <span className="text-base font-bold text-foreground">Total</span>
                <span className="text-2xl font-black text-foreground leading-none">
                  ${(hasSentKot ? billingTotal : total).toFixed(2)}
                </span>
              </div>
              {isPartialPay && getOrderPaidAmount(activeOrder?.paymentSplits) > 0 && (
                <div className="mt-2 space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-bold">
                  <div className="flex justify-between text-emerald-700">
                    <span>Already Paid</span>
                    <span>
                      ${getOrderPaidAmount(activeOrder?.paymentSplits).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-amber-800">
                    <span>Remaining Unpaid</span>
                    <span>
                      $
                      {Math.max(
                        0,
                        (hasSentKot ? billingTotal : total) -
                        getOrderPaidAmount(activeOrder?.paymentSplits),
                      ).toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button
                onClick={handleSendToKitchen}
                disabled={cart.length === 0 || isSubmitting || hasSentKot}
                className="flex-1 h-14 border border-secondary-border bg-secondary hover:bg-secondary-hover text-secondary-foreground font-bold text-sm rounded-xl shadow-none disabled:opacity-50"
              >
                {isSubmitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : hasSentKot ? (
                  "KOT Sent"
                ) : (
                  "Kitchen / KOT"
                )}
              </Button>
              {isPaid && hasTableSession ? (
                <Button
                  onClick={() => handleReleaseTable(true)}
                  disabled={isReleasingTable}
                  className="flex-1 h-14 border border-primary-border bg-primary hover:bg-primary-hover text-primary-foreground font-bold text-sm rounded-xl shadow-none"
                >
                  {isReleasingTable ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    "Release Table"
                  )}
                </Button>
              ) : (
                <Button
                  onClick={openPaymentModal}
                  disabled={!canPayBill}
                  className="flex-1 h-14 border border-destructive-border bg-destructive hover:bg-destructive-hover text-destructive-foreground font-bold text-sm rounded-xl shadow-none disabled:opacity-50"
                >
                  {isPaid
                    ? "Paid"
                    : isPartialPay
                      ? `Pay Remaining ($${Math.max(
                        0,
                        (hasSentKot ? billingTotal : total) -
                        getOrderPaidAmount(activeOrder?.paymentSplits),
                      ).toFixed(2)})`
                      : "Pay Now"}
                </Button>
              )}
            </div>
            {hasSentKot && activeOrder?._id && !isPaid && (
              <Button
                type="button"
                onClick={handlePrintBill}
                className="w-full h-12 mt-2 border border-primary-border bg-primary hover:bg-primary-hover text-primary-foreground font-bold text-sm rounded-xl shadow-none gap-2"
              >
                <Printer className="w-4 h-4" />
                Print Bill
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* KITCHEN / PARTY NAME MODAL */}
      {isKitchenModalOpen && !isStaffOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 bg-zinc-900/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl w-full max-w-md shadow-2xl flex max-h-[calc(100dvh-1rem)] flex-col">
            <div className="p-5 border-b border-border flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  {isTakeAway ? "Bill under whose name?" : "Party Name"}
                </h2>
                <p className="text-sm font-semibold text-muted-foreground mt-0.5">
                  {isTakeAway
                    ? "Optional — leave blank if no customer name."
                    : "Whose bill is this for? Optional — leave blank if no party name."}
                </p>
              </div>
              <button
                onClick={() => setIsKitchenModalOpen(false)}
                className="w-8 h-8 bg-surface-muted rounded-full flex items-center justify-center text-muted-foreground hover:bg-surface-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" /> Customer / Party Name
                  <span className="text-muted-foreground font-semibold normal-case">
                    (optional)
                  </span>
                </label>
                <Input
                  placeholder="e.g. John Doe"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="h-12 border-border rounded-lg text-sm font-semibold focus-visible:ring-ring"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" /> Phone
                  <span className="text-muted-foreground font-semibold normal-case">
                    (optional)
                  </span>
                </label>
                <div className="flex">
                  <Select
                    value={guestCountryCode}
                    onValueChange={setGuestCountryCode}
                  >
                    <SelectTrigger className="w-35 h-12 text-xs rounded-r-none border-r-0 border-border bg-surface-muted font-medium">
                      <SelectValue placeholder="+1" />
                    </SelectTrigger>
                    <SelectContent className="bg-surface max-h-60">
                      {countryCodes.map((entry) => (
                        <SelectItem key={entry.code} value={entry.code}>
                          {entry.code} {entry.country}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="tel"
                    inputMode="tel"
                    placeholder="e.g. 5551234567"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    className="h-12 border-border rounded-l-none text-sm font-semibold focus-visible:ring-ring flex-1"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5" /> Email
                  <span className="text-muted-foreground font-semibold normal-case">
                    (optional)
                  </span>
                </label>
                <Input
                  type="email"
                  placeholder="e.g. guest@email.com"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  className="h-12 border-border rounded-lg text-sm font-semibold focus-visible:ring-ring"
                />
              </div>

              {isLegacyNew && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" /> Table Number
                    <span className="text-muted-foreground font-semibold normal-case">
                      (if no name)
                    </span>
                  </label>
                  <Input
                    placeholder="e.g. T-01"
                    value={guestTable}
                    onChange={(e) => setGuestTable(e.target.value)}
                    className="h-12 border-border rounded-lg text-sm font-semibold focus-visible:ring-ring"
                  />
                </div>
              )}

              {hasTableSession && (
                <div className="bg-surface-muted border border-border rounded-xl p-3 text-sm font-semibold text-muted-foreground space-y-1">
                  {getDisplayTableNo() && (
                    <div>
                      {" "}
                      <span className="text-foreground">
                        {getDisplayTableNo()}
                      </span>
                    </div>
                  )}
                  {sessionData?.guestCount != null && (
                    <div>
                      Guests:{" "}
                      <span className="text-foreground">
                        {sessionData.guestCount}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-5 border-t border-border flex gap-3">
              <Button
                variant="outline"
                onClick={() => setIsKitchenModalOpen(false)}
                className="flex-1 h-12 rounded-xl font-bold border-border shadow-none bg-destructive text-white hover:bg-destructive-hover"
              >
                Cancel
              </Button>
              <Button
                onClick={handleConfirmKitchen}
                disabled={isSubmitting}
                className="flex-2 h-12 rounded-xl bg-secondary hover:bg-secondary-hover text-white font-bold shadow-none flex items-center justify-center"
              >
                {isSubmitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  "Confirm & Send"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      <StaffOrderPartyModal
        open={isStaffModalOpen}
        onClose={() => setIsStaffModalOpen(false)}
        employees={employees}
        selectedStaffId={selectedStaffId}
        onStaffChange={setSelectedStaffId}
        staffOrderReason={staffOrderReason}
        onReasonChange={setStaffOrderReason}
        onConfirm={handleConfirmStaff}
        isSubmitting={isSubmitting}
      />

      {/* OPTIONS MODAL */}
      {isOptionsModalOpen &&
        selectedProduct &&
        (() => {
          const isOffer = isOfferItem(selectedProduct);
          const offerInclusions = cleanOfferList(selectedProduct.inclusions);
          const offerChoices = cleanOfferList(selectedProduct.choices);
          const offerDrinks = cleanOfferList(selectedProduct.drinks);
          const productDressingGroups = normalizeDressingOptions(
            selectedProduct.dressingOptions,
          );
          const productCustomDataGroups = normalizeCustomData(
            selectedProduct.customData,
          );
          const productChoiceGroups = normalizeChoiceOptions(
            selectedProduct.choiceOptions,
          );
          const hasVariants =
            Array.isArray(selectedProduct.variants) &&
            selectedProduct.variants.length > 0;
          const hasPrepStyles =
            Array.isArray(selectedProduct.preparationStyles) &&
            selectedProduct.preparationStyles.filter(Boolean).length > 0;
          const hasAddons =
            Array.isArray(selectedProduct.addons) &&
            selectedProduct.addons.length > 0;

          const sectionIds = isOffer
            ? [
              ...(offerInclusions.length > 0 ? ["inclusions"] : []),
              ...(offerChoices.length > 0 ? ["choices"] : []),
              ...(offerDrinks.length > 0 ? ["drinks"] : []),
            ]
            : [
              ...(hasVariants ? ["variants"] : []),
              ...(hasPrepStyles ? ["preparation"] : []),
              ...productDressingGroups.map(
                (group, i) => `dressing-${i}-${group.name}`,
              ),
              ...productCustomDataGroups.map(
                (group, i) => `custom-${i}-${group.name}`,
              ),
              ...productChoiceGroups.map(
                (group, i) => `choice-${i}-${group.name}`,
              ),
              ...(hasAddons ? ["addons"] : []),
            ];
          const defaultOpen = (() => {
            if (isOffer) {
              return sectionIds[0] ? [sectionIds[0]] : [];
            }
            if (editingCartItem && isStandaloneExtraLine(editingCartItem)) {
              return sectionIds.includes("addons")
                ? ["addons"]
                : sectionIds[0]
                  ? [sectionIds[0]]
                  : [];
            }
            if (editingCartItem) {
              const open = [];
              if (hasVariants && sectionIds.includes("variants")) {
                open.push("variants");
              }
              if (
                hasPrepStyles &&
                editingCartItem.preparationStyle &&
                sectionIds.includes("preparation")
              ) {
                open.push("preparation");
              }
              const savedDressingGroups = normalizeDressingSelections(
                editingCartItem.dressingSelections,
              );
              productDressingGroups.forEach((group, i) => {
                const value = `dressing-${i}-${group.name}`;
                const hasSelection = savedDressingGroups.some(
                  (g) =>
                    g.name.toLowerCase() === group.name.toLowerCase() &&
                    g.options?.some((o) => o.subOptions?.length > 0),
                );
                if (hasSelection && sectionIds.includes(value)) {
                  open.push(value);
                }
              });
              const savedCustomGroups = normalizeCustomDataSelections(
                editingCartItem.customDataSelections,
              );
              productCustomDataGroups.forEach((group, i) => {
                const value = `custom-${i}-${group.name}`;
                const hasSelection = savedCustomGroups.some(
                  (g) =>
                    g.name.toLowerCase() === group.name.toLowerCase() &&
                    g.subChoices?.length > 0,
                );
                if (hasSelection && sectionIds.includes(value)) {
                  open.push(value);
                }
              });
              const savedChoiceGroups = normalizeChoiceSelections(
                editingCartItem.choiceSelections,
              );
              productChoiceGroups.forEach((group, i) => {
                const value = `choice-${i}-${group.name}`;
                const hasSelection = savedChoiceGroups.some(
                  (g) =>
                    g.name.toLowerCase() === group.name.toLowerCase() &&
                    g.subChoices?.length > 0,
                );
                if (hasSelection && sectionIds.includes(value)) {
                  open.push(value);
                }
              });
              if (open.length > 0) return open;
              return sectionIds[0] ? [sectionIds[0]] : [];
            }
            return sectionIds.filter((sectionId) => sectionId === "variants");
          })();
          const editModalKey = editingCartItem
            ? `edit-${editingCartItem.cartId || editingCartItem.id}-${isStandaloneExtraLine(editingCartItem) ? "extra" : "main"}`
            : "new";
          const columnCount = Math.min(3, Math.max(1, sectionIds.length));
          const sectionColumns = isOffer
            ? Array.from({ length: columnCount }, (_, columnIndex) =>
              sectionIds.filter(
                (_, sectionIndex) => sectionIndex % columnCount === columnIndex,
              ),
            )
            : [
              sectionIds.filter((sectionId) => sectionId === "variants"),
              sectionIds.filter(
                (sectionId) =>
                  sectionId !== "variants" && sectionId !== "addons",
              ),
              sectionIds.filter((sectionId) => sectionId === "addons"),
            ].filter((column) => column.length > 0);
          const activeColumnCount = Math.max(1, sectionColumns.length);
          const showDraftColumn =
            hideOptionQty &&
            !editingCartItem &&
            !isOffer &&
            draftCustomizations.length > 0;
          const totalColumnCount = activeColumnCount + (showDraftColumn ? 1 : 0);
          const modalMaxWidthClass =
            totalColumnCount === 1
              ? "max-w-[560px]"
              : totalColumnCount === 2
                ? "max-w-[1040px]"
                : totalColumnCount === 3
                  ? "max-w-[1500px]"
                  : "max-w-[1720px]";
          const optionsGridClass =
            totalColumnCount === 1
              ? "grid h-full min-h-0 grid-cols-1 gap-3"
              : totalColumnCount === 2
                ? "grid h-full min-h-0 grid-cols-1 gap-3 md:grid-cols-2"
                : totalColumnCount === 3
                  ? "grid h-full min-h-0 grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
                  : "grid h-full min-h-0 grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4";
          const accordionItemClass =
            "min-w-0 overflow-hidden rounded border border-border bg-surface shadow-none";
          const accordionTriggerClass =
            "px-3 py-3 text-md font-bold text-foreground hover:no-underline hover:bg-surface-muted";
          const accordionContentClass = "min-w-0 px-2.5 pt-2.5 pb-2.5";
          const productKey =
            selectedProduct._id ||
            selectedProduct.id ||
            selectedProduct.name ||
            "options";

          return (
            <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto p-4 bg-zinc-900/50 backdrop-blur-sm">
              <div
                className={`bg-surface rounded-2xl w-[calc(100vw-2rem)] ${modalMaxWidthClass} h-[85dvh] max-h-[calc(100dvh-1rem)] shadow-2xl flex flex-col animate-in zoom-in-95 duration-200`}
              >
                <div className="p-4 bg-surface-muted border-b border-border flex items-center justify-between shrink-0 rounded-t-2xl">
                  <div>
                    <h2 className="text-lg font-bold text-foreground">
                      {isOffer ? (
                        <span className="text-[10px] font-bold text-violet-700 bg-violet-50 border border-violet-100 rounded px-1.5 py-0.5 mr-2 align-middle">
                          OFFER
                        </span>
                      ) : selectedProduct.productCode ? (
                        <span className="text-white bg-secondary-foreground border-2 px-2 py-1 rounded mr-2">
                          {selectedProduct.productCode}
                        </span>
                      ) : null}
                      {selectedProduct.name}
                      {(() => {
                        const hdrRule = !isOffer
                          ? resolveProductDayDiscount(
                            selectedProduct,
                            activeDayDiscounts,
                          )
                          : null;
                        return hdrRule ? (
                          <span className="ml-2 inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[14px] font-extrabold text-emerald-800 align-middle">
                            {hdrRule.dayOfWeek} · {formatDayDiscountBadge(hdrRule)}
                          </span>
                        ) : null;
                      })()}
                    </h2>
                    <p className="text-sm font-medium text-muted-foreground mt-0.5">
                      {isOffer
                        ? "Select inclusions, one choice and one drink"
                        : "Select variations and extras"}
                    </p>
                  </div>
                  <button
                    onClick={closeOptionsModal}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-muted-foreground hover:bg-surface-muted transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-hidden p-6">
                  <div className={optionsGridClass}>
                    {sectionColumns.map((columnSectionIds, columnIndex) => (
                      <div
                        key={`${productKey}-column-${columnIndex}`}
                        className="h-full min-w-0 min-h-0 overflow-y-scroll custom-scrollbar [scrollbar-gutter:stable]"
                      >
                        <Accordion
                          key={`${productKey}-${editModalKey}-${columnIndex}`}
                          type="multiple"
                          defaultValue={defaultOpen.filter((sectionId) =>
                            columnSectionIds.includes(sectionId),
                          )}
                          className="min-w-0 space-y-3"
                        >
                          {isOffer ? (
                            <>
                              {offerInclusions.length > 0 &&
                                columnSectionIds.includes("inclusions") && (
                                  <AccordionItem
                                    value="inclusions"
                                    className={accordionItemClass}
                                  >
                                    <AccordionTrigger
                                      className={accordionTriggerClass}
                                    >
                                      Inclusions
                                    </AccordionTrigger>
                                    <AccordionContent
                                      className={accordionContentClass}
                                    >
                                      <div className="grid gap-2">
                                        {offerInclusions.map((item) => (
                                          <label
                                            key={item}
                                            className={`flex items-center border p-3 rounded-lg cursor-pointer transition-colors ${selectedOfferInclusions.includes(
                                              item,
                                            )
                                              ? "border-primary bg-primary-soft"
                                              : "border-border hover:border-primary/60"
                                              }`}
                                          >
                                            <div className="min-w-0 flex-1 flex items-center gap-3 text-[13px] font-bold text-foreground">
                                              <input
                                                type="checkbox"
                                                checked={selectedOfferInclusions.includes(
                                                  item,
                                                )}
                                                onChange={() =>
                                                  toggleOfferOption(
                                                    setSelectedOfferInclusions,
                                                    item,
                                                  )
                                                }
                                                className="w-4 h-4 accent-orange-500"
                                              />
                                              <span className="line-clamp-2 break-words">
                                                {item}
                                              </span>
                                            </div>
                                          </label>
                                        ))}
                                      </div>
                                    </AccordionContent>
                                  </AccordionItem>
                                )}

                              {offerChoices.length > 0 &&
                                columnSectionIds.includes("choices") && (
                                  <AccordionItem
                                    value="choices"
                                    className={accordionItemClass}
                                  >
                                    <AccordionTrigger
                                      className={accordionTriggerClass}
                                    >
                                      Choices (pick one)
                                    </AccordionTrigger>
                                    <AccordionContent
                                      className={accordionContentClass}
                                    >
                                      <div
                                        className="grid gap-2"
                                        role="radiogroup"
                                        aria-label="Offer choices"
                                      >
                                        {offerChoices.map((choice) => (
                                          <label
                                            key={choice}
                                            className={`flex items-center border p-3 rounded-lg cursor-pointer transition-colors ${selectedOfferChoices[0] === choice
                                              ? "border-primary bg-primary-soft"
                                              : "border-border hover:border-primary/60"
                                              }`}
                                          >
                                            <div className="min-w-0 flex-1 flex items-center gap-3 text-[13px] font-bold text-foreground">
                                              <input
                                                type="radio"
                                                name="offer-choice"
                                                checked={
                                                  selectedOfferChoices[0] ===
                                                  choice
                                                }
                                                onChange={() =>
                                                  selectOfferSingleOption(
                                                    setSelectedOfferChoices,
                                                    choice,
                                                  )
                                                }
                                                className="w-4 h-4 accent-orange-500"
                                              />
                                              <span className="line-clamp-2 break-words">
                                                {choice}
                                              </span>
                                            </div>
                                          </label>
                                        ))}
                                      </div>
                                    </AccordionContent>
                                  </AccordionItem>
                                )}

                              {offerDrinks.length > 0 &&
                                columnSectionIds.includes("drinks") && (
                                  <AccordionItem
                                    value="drinks"
                                    className={accordionItemClass}
                                  >
                                    <AccordionTrigger
                                      className={accordionTriggerClass}
                                    >
                                      Drinks (pick one)
                                    </AccordionTrigger>
                                    <AccordionContent
                                      className={accordionContentClass}
                                    >
                                      <div
                                        className="grid gap-2"
                                        role="radiogroup"
                                        aria-label="Offer drinks"
                                      >
                                        {offerDrinks.map((drink) => (
                                          <label
                                            key={drink}
                                            className={`flex items-center border p-3 rounded-lg cursor-pointer transition-colors ${selectedOfferDrinks[0] === drink
                                              ? "border-primary bg-primary-soft"
                                              : "border-border hover:border-primary/60"
                                              }`}
                                          >
                                            <div className="min-w-0 flex-1 flex items-center gap-3 text-[13px] font-bold text-foreground">
                                              <input
                                                type="radio"
                                                name="offer-drink"
                                                checked={
                                                  selectedOfferDrinks[0] ===
                                                  drink
                                                }
                                                onChange={() =>
                                                  selectOfferSingleOption(
                                                    setSelectedOfferDrinks,
                                                    drink,
                                                  )
                                                }
                                                className="w-4 h-4 accent-orange-500"
                                              />
                                              <span>{drink}</span>
                                            </div>
                                          </label>
                                        ))}
                                      </div>
                                    </AccordionContent>
                                  </AccordionItem>
                                )}
                            </>
                          ) : (
                            <>
                              {hasVariants &&
                                columnSectionIds.includes("variants") && (
                                  <AccordionItem
                                    value="variants"
                                    className={accordionItemClass}
                                  >
                                    <AccordionTrigger
                                      className={accordionTriggerClass}
                                    >
                                      <span className="flex items-center gap-2">
                                        <span>Variants</span>
                                        {hideOptionQty &&
                                          Number(selectedProduct.maxVariants) >
                                          0 ? (
                                          <span className="rounded-full bg-surface-muted border border-border px-2 py-0.5 text-[10px] font-bold text-foreground">
                                            Max {selectedProduct.maxVariants} (
                                            {
                                              Object.values(
                                                variantQtyBySize,
                                              ).filter((q) => q > 0).length
                                            }
                                            /{selectedProduct.maxVariants})
                                          </span>
                                        ) : null}
                                      </span>
                                    </AccordionTrigger>
                                    <AccordionContent
                                      className={accordionContentClass}
                                    >
                                      {(() => {
                                        const modalDayRule = resolveProductDayDiscount(
                                          selectedProduct,
                                          activeDayDiscounts,
                                        );
                                        return (
                                          <>
                                            <div className="flex min-w-0 overflow-hidden text-[10px] font-bold uppercase tracking-wider text-foreground mb-2 border-b border-border pb-2 px-1 gap-1">
                                              <div className="flex-1 min-w-0">
                                                Option
                                              </div>
                                              {!hideOptionQty && (
                                                <div className="w-20 text-center">
                                                  Qty
                                                </div>
                                              )}
                                              {!hideOptionPrices && (
                                                <div className="w-14 text-center">
                                                  Base
                                                </div>
                                              )}
                                              {modalDayRule ? (
                                                <div className="w-24 text-center text-emerald-700">
                                                  {modalDayRule.dayOfWeek} Discount
                                                </div>
                                              ) : null}
                                              {!hideOptionPrices && (
                                                <div className="w-20 text-right">
                                                  Total
                                                </div>
                                              )}
                                            </div>
                                            <div className="grid min-w-0 gap-2">
                                              {selectedProduct.variants.map(
                                                (v, idx) => {
                                                  const variantKey = getVariantKey(
                                                    v,
                                                    idx,
                                                  );
                                                  const qty =
                                                    variantQtyBySize[variantKey] || 0;
                                                  const isChecked = qty > 0;
                                                  const discountAmount =
                                                    calculateItemDiscount(
                                                      selectedProduct,
                                                      v.price,
                                                    );
                                                  const discountedPrice = Math.max(
                                                    0,
                                                    v.price - discountAmount,
                                                  );
                                                  const variantChoiceGroups =
                                                    normalizeChoiceOptions(
                                                      v?.choiceOptions,
                                                    );
                                                  const variantDressingGroups =
                                                    normalizeDressingOptions(
                                                      v?.dressingOptions,
                                                    );
                                                  const taxAmount = calculateItemTax(
                                                    selectedProduct,
                                                    discountedPrice,
                                                  );
                                                  const unitFinal =
                                                    discountedPrice + taxAmount;
                                                  const lineTotal = unitFinal * qty;

                                                  return (
                                                    <div
                                                      key={variantKey}
                                                      className={`min-w-0 overflow-hidden border p-3 rounded-lg transition-colors gap-1 ${isChecked
                                                        ? "border-primary bg-primary-soft"
                                                        : "border-border"
                                                        }`}
                                                    >
                                                      <div
                                                        onClick={
                                                          hideOptionQty
                                                            ? () =>
                                                              toggleHideQtyVariant(
                                                                variantKey,
                                                              )
                                                            : undefined
                                                        }
                                                        role={
                                                          hideOptionQty
                                                            ? "button"
                                                            : undefined
                                                        }
                                                        tabIndex={
                                                          hideOptionQty
                                                            ? 0
                                                            : undefined
                                                        }
                                                        onKeyDown={
                                                          hideOptionQty
                                                            ? (e) => {
                                                              if (
                                                                e.key ===
                                                                "Enter" ||
                                                                e.key === " "
                                                              ) {
                                                                e.preventDefault();
                                                                toggleHideQtyVariant(
                                                                  variantKey,
                                                                );
                                                              }
                                                            }
                                                            : undefined
                                                        }
                                                        className={`flex min-w-0 items-center gap-1 overflow-hidden ${hideOptionQty ? "cursor-pointer select-none" : ""}`}
                                                      >
                                                        {hideOptionQty && (
                                                          <span
                                                            className={`mr-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${isChecked
                                                              ? "border-zinc-900 bg-zinc-900 text-white"
                                                              : "border-zinc-400 bg-white text-transparent"
                                                              }`}
                                                          >
                                                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                                                          </span>
                                                        )}
                                                        <div
                                                          className={`flex-1 min-w-0 overflow-hidden text-[13px] font-bold ${isChecked ? "text-foreground" : "text-foreground"}`}
                                                        >
                                                          <span className="line-clamp-2 wrap-break-word">
                                                            {v.size}
                                                          </span>
                                                        </div>
                                                        {!hideOptionQty && (
                                                          <div className="w-20 shrink-0 flex items-center justify-center gap-1">
                                                            <button
                                                              type="button"
                                                              onClick={() =>
                                                                setVariantQty(
                                                                  variantKey,
                                                                  qty - 1,
                                                                )
                                                              }
                                                              className="w-8 h-8 rounded border bg-surface-muted flex items-center justify-center text-foreground hover:bg-surface-muted"
                                                              aria-label={`Decrease ${v.size}`}
                                                            >
                                                              <Minus className="w-3.5 h-3.5" />
                                                            </button>
                                                            <span className="w-5 text-center font-bold text-sm text-foreground">
                                                              {qty}
                                                            </span>
                                                            <button
                                                              type="button"
                                                              onClick={() =>
                                                                setVariantQty(
                                                                  variantKey,
                                                                  qty + 1,
                                                                )
                                                              }
                                                              className="w-8 h-8 rounded border bg-surface-muted flex items-center justify-center text-foreground hover:bg-surface-muted"
                                                              aria-label={`Increase ${v.size}`}
                                                            >
                                                              <Plus className="w-3.5 h-3.5" />
                                                            </button>
                                                          </div>
                                                        )}
                                                        {!hideOptionPrices && (
                                                          <div className="w-15 text-center font-bold text-[12px] text-foreground">
                                                            <div>${discountedPrice.toFixed(2)}</div>
                                                            {discountAmount > 0 ? (
                                                              <div className="text-[10px] font-semibold text-muted-foreground line-through">
                                                                ${Number(v.price || 0).toFixed(2)}
                                                              </div>
                                                            ) : null}
                                                          </div>
                                                        )}
                                                        {modalDayRule ? (
                                                          <div className="w-24 shrink-0 text-center text-[11px] font-extrabold text-emerald-700">
                                                            {formatDayDiscountShort(modalDayRule)}
                                                          </div>
                                                        ) : null}

                                                        {!hideOptionPrices && (
                                                          <div className="w-20 text-right font-bold text-[13px] text-foreground">
                                                            $
                                                            {(qty > 0
                                                              ? lineTotal
                                                              : unitFinal
                                                            ).toFixed(2)}
                                                          </div>
                                                        )}
                                                      </div>
                                                      {(() => {
                                                        if (
                                                          !variantChoiceGroups.length
                                                        )
                                                          return null;
                                                        return (
                                                          <div className="mt-3 space-y-3 border-t border-border pt-3">
                                                            <div className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                                                              Choice Options
                                                            </div>
                                                            {variantChoiceGroups.map(
                                                              (group, groupIndex) => {
                                                                const selected =
                                                                  selectedVariantChoices[
                                                                  variantKey
                                                                  ]?.[groupIndex] ||
                                                                  [];
                                                                return (
                                                                  <div
                                                                    key={`variant-${variantKey}-choice-${groupIndex}`}
                                                                    className="space-y-2"
                                                                    role="radiogroup"
                                                                    aria-label={
                                                                      group.name
                                                                    }
                                                                  >
                                                                    <div className="text-[13px] font-semibold text-foreground">
                                                                      {group.name}
                                                                    </div>
                                                                    <div className="grid gap-2 grid-cols-1">
                                                                      {(
                                                                        group.subChoices ||
                                                                        []
                                                                      ).map((sub) => {
                                                                        const optName =
                                                                          getSubChoiceName(
                                                                            sub,
                                                                          );
                                                                        const optPrice =
                                                                          Math.round(
                                                                            (Number(
                                                                              sub?.price,
                                                                            ) ||
                                                                              0) *
                                                                            100,
                                                                          ) / 100;
                                                                        const checked =
                                                                          selected[0] ===
                                                                          optName;
                                                                        const subOptionsList =
                                                                          Array.isArray(sub?.subOptions)
                                                                            ? sub.subOptions
                                                                            : [];
                                                                        const activeSubOpt =
                                                                          selectedVariantSubOptions[variantKey]?.[groupIndex]?.[optName] || "";
                                                                        return (
                                                                          <div key={optName} className="space-y-1.5">
                                                                            <label
                                                                              className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-2.5 text-sm font-semibold ${checked
                                                                                ? "border-primary bg-primary-soft"
                                                                                : "border-border"
                                                                                }`}
                                                                            >
                                                                              <span className="flex items-center gap-3 min-w-0">
                                                                                <input
                                                                                  type="radio"
                                                                                  name={`variant-${variantKey}-choice-${groupIndex}`}
                                                                                  checked={
                                                                                    checked
                                                                                  }
                                                                                  onChange={() =>
                                                                                    selectVariantSubChoice(
                                                                                      variantKey,
                                                                                      groupIndex,
                                                                                      optName,
                                                                                    )
                                                                                  }
                                                                                  className="h-4 w-4 accent-orange-500 shrink-0"
                                                                                />
                                                                                <span className="truncate">
                                                                                  {
                                                                                    optName
                                                                                  }
                                                                                </span>
                                                                              </span>
                                                                              {optPrice >
                                                                                0 ? (
                                                                                <span className="shrink-0 tabular-nums text-foreground">
                                                                                  +$
                                                                                  {optPrice.toFixed(
                                                                                    2,
                                                                                  )}
                                                                                </span>
                                                                              ) : null}
                                                                            </label>
                                                                            {subOptionsList.length > 0 && (
                                                                              <div className="flex flex-wrap gap-2 pl-3">
                                                                                {subOptionsList.map((subOpt) => {
                                                                                  const isSubSelected = checked && activeSubOpt === subOpt;
                                                                                  return (
                                                                                    <button
                                                                                      key={`${optName}-${subOpt}`}
                                                                                      type="button"
                                                                                      onClick={() =>
                                                                                        selectVariantSubOption(
                                                                                          variantKey,
                                                                                          groupIndex,
                                                                                          optName,
                                                                                          subOpt,
                                                                                        )
                                                                                      }
                                                                                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${isSubSelected
                                                                                        ? "border-primary bg-primary-soft text-foreground"
                                                                                        : "border-border bg-surface text-foreground hover:border-primary/60"
                                                                                        }`}
                                                                                    >
                                                                                      <span
                                                                                        className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center shrink-0 ${isSubSelected
                                                                                          ? "border-primary"
                                                                                          : "border-border"
                                                                                          }`}
                                                                                      >
                                                                                        {isSubSelected ? (
                                                                                          <span className="h-2 w-2 rounded-full bg-primary" />
                                                                                        ) : null}
                                                                                      </span>
                                                                                      <span>{subOpt}</span>
                                                                                    </button>
                                                                                  );
                                                                                })}
                                                                              </div>
                                                                            )}
                                                                          </div>
                                                                        );
                                                                      })}
                                                                    </div>
                                                                  </div>
                                                                );
                                                              },
                                                            )}
                                                          </div>
                                                        );
                                                      })()}
                                                      {(() => {
                                                        if (
                                                          !variantDressingGroups.length
                                                        )
                                                          return null;
                                                        return (
                                                          <div className="mt-3 space-y-3 border-t border-border pt-3">
                                                            {variantDressingGroups.map(
                                                              (group, groupIndex) => {
                                                                const groupMap =
                                                                  selectedVariantDressings[
                                                                  variantKey
                                                                  ]?.[groupIndex] || {};
                                                                const totalChecked =
                                                                  Object.values(groupMap).reduce(
                                                                    (sum, arr) =>
                                                                      sum +
                                                                      (Array.isArray(arr)
                                                                        ? arr.length
                                                                        : 0),
                                                                    0,
                                                                  );
                                                                const maxSelect =
                                                                  Number(group.maxSelect) || 0;
                                                                return (
                                                                  <div
                                                                    key={`variant-${variantKey}-dressing-${groupIndex}`}
                                                                    className="space-y-2.5"
                                                                  >
                                                                    <div className="flex items-center justify-between gap-2">
                                                                      <div className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                                                                        {group.name}
                                                                      </div>
                                                                      {maxSelect > 0 ? (
                                                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-muted text-foreground border border-border">
                                                                          Max {maxSelect} ({totalChecked}/{maxSelect})
                                                                        </span>
                                                                      ) : null}
                                                                    </div>
                                                                    <div className="space-y-2.5">
                                                                      {group.options.map(
                                                                        (opt, optIndex) => {
                                                                          const pickedList =
                                                                            Array.isArray(
                                                                              groupMap[optIndex],
                                                                            )
                                                                              ? groupMap[optIndex]
                                                                              : [];
                                                                          const optPrice =
                                                                            Math.round(
                                                                              (Number(opt.price) ||
                                                                                0) * 100,
                                                                            ) / 100;
                                                                          return (
                                                                            <div
                                                                              key={`variant-${variantKey}-dressing-${groupIndex}-opt-${optIndex}`}
                                                                              className="space-y-1.5"
                                                                            >
                                                                              <div className="flex items-center justify-between gap-2 text-[13px] font-semibold text-foreground">
                                                                                <span>{opt.name}</span>
                                                                                {optPrice > 0 ? (
                                                                                  <span className="shrink-0 tabular-nums text-emerald-700 text-xs font-bold">
                                                                                    +${optPrice.toFixed(2)}
                                                                                  </span>
                                                                                ) : null}
                                                                              </div>
                                                                              <div className="grid gap-1.5 grid-cols-1 sm:grid-cols-2">
                                                                                {opt.subOptions.map(
                                                                                  (subOpt) => {
                                                                                    const isSubChecked =
                                                                                      pickedList.includes(
                                                                                        subOpt,
                                                                                      );
                                                                                    const isLimitReached =
                                                                                      !isSubChecked &&
                                                                                      maxSelect > 0 &&
                                                                                      totalChecked >=
                                                                                      maxSelect;
                                                                                    return (
                                                                                      <label
                                                                                        key={`${opt.name}-${subOpt}`}
                                                                                        className={`flex items-center gap-2.5 rounded-lg border p-2 text-xs font-semibold transition-colors ${isSubChecked
                                                                                          ? "border-emerald-500 bg-emerald-50/40 text-emerald-950 cursor-pointer"
                                                                                          : isLimitReached
                                                                                            ? "border-border bg-surface-muted text-muted-foreground cursor-not-allowed"
                                                                                            : "border-border bg-surface text-foreground hover:border-emerald-300 cursor-pointer"
                                                                                          }`}
                                                                                      >
                                                                                        <input
                                                                                          type="checkbox"
                                                                                          checked={
                                                                                            isSubChecked
                                                                                          }
                                                                                          disabled={
                                                                                            isLimitReached
                                                                                          }
                                                                                          onChange={() =>
                                                                                            toggleVariantDressingSubOption(
                                                                                              variantKey,
                                                                                              groupIndex,
                                                                                              optIndex,
                                                                                              subOpt,
                                                                                              maxSelect,
                                                                                            )
                                                                                          }
                                                                                          className="h-4 w-4 accent-emerald-600 shrink-0 rounded"
                                                                                        />
                                                                                        <span className="truncate">
                                                                                          {subOpt}
                                                                                        </span>
                                                                                      </label>
                                                                                    );
                                                                                  },
                                                                                )}
                                                                              </div>
                                                                            </div>
                                                                          );
                                                                        },
                                                                      )}
                                                                    </div>
                                                                  </div>
                                                                );
                                                              },
                                                            )}
                                                          </div>
                                                        );
                                                      })()}
                                                    </div>
                                                  );
                                                },
                                              )}
                                            </div>
                                          </>
                                        );
                                      })()}
                                    </AccordionContent>
                                  </AccordionItem>
                                )}

                              {hasPrepStyles &&
                                columnSectionIds.includes("preparation") && (
                                  <AccordionItem
                                    value="preparation"
                                    className={accordionItemClass}
                                  >
                                    <AccordionTrigger
                                      className={accordionTriggerClass}
                                    >
                                      {selectedProduct?.preparationStyleLabel?.trim() ||
                                        "Preparation Style"}
                                    </AccordionTrigger>
                                    <AccordionContent
                                      className={accordionContentClass}
                                    >
                                      <div className="space-y-2">
                                        <div className="grid grid-cols-2 gap-2">
                                          {selectedProduct.preparationStyles
                                            .filter(Boolean)
                                            .map((style) => (
                                              <label
                                                key={style}
                                                className={`flex items-center border p-3 rounded-lg cursor-pointer transition-colors ${selectedPreparationStyle ===
                                                  style
                                                  ? "border-primary bg-primary-soft"
                                                  : "border-border hover:border-primary/60"
                                                  }`}
                                              >
                                                <div className="min-w-0 flex-1 flex items-center gap-3 text-[13px] font-bold text-foreground">
                                                  <input
                                                    type="radio"
                                                    name="preparationStyle"
                                                    checked={
                                                      selectedPreparationStyle ===
                                                      style
                                                    }
                                                    onChange={() =>
                                                      setSelectedPreparationStyle(
                                                        style,
                                                      )
                                                    }
                                                    className="w-4 h-4 accent-orange-500 shrink-0"
                                                  />
                                                  <span className="min-w-0 line-clamp-2 break-words">
                                                    {style}
                                                  </span>
                                                </div>
                                              </label>
                                            ))}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedPreparationStyle("")
                                          }
                                          className="text-left text-xs font-semibold text-muted-foreground hover:text-foreground px-1"
                                        >
                                          Clear style
                                        </button>
                                      </div>
                                    </AccordionContent>
                                  </AccordionItem>
                                )}

                              {productDressingGroups.map(
                                (group, groupIndex) => {
                                  const value = `dressing-${groupIndex}-${group.name}`;
                                  if (!columnSectionIds.includes(value))
                                    return null;
                                  const groupMap =
                                    selectedProductDressings[groupIndex] || {};
                                  const totalChecked = Object.values(
                                    groupMap,
                                  ).reduce(
                                    (sum, arr) =>
                                      sum +
                                      (Array.isArray(arr) ? arr.length : 0),
                                    0,
                                  );
                                  const maxSelect =
                                    Number(group.maxSelect) || 0;
                                  return (
                                    <AccordionItem
                                      key={value}
                                      value={value}
                                      className={accordionItemClass}
                                    >
                                      <AccordionTrigger
                                        className={accordionTriggerClass}
                                      >
                                        <span className="flex items-center gap-2 min-w-0">
                                          <span className="truncate">
                                            {group.name}
                                          </span>
                                          {maxSelect > 0 ? (
                                            <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-muted text-foreground border border-border">
                                              Max {maxSelect} ({totalChecked}/
                                              {maxSelect})
                                            </span>
                                          ) : null}
                                        </span>
                                      </AccordionTrigger>
                                      <AccordionContent
                                        className={accordionContentClass}
                                      >
                                        <div className="space-y-3">
                                          {group.options.map(
                                            (opt, optIndex) => {
                                              const pickedList = Array.isArray(
                                                groupMap[optIndex],
                                              )
                                                ? groupMap[optIndex]
                                                : [];
                                              const optPrice =
                                                Math.round(
                                                  (Number(opt.price) || 0) *
                                                  100,
                                                ) / 100;
                                              return (
                                                <div
                                                  key={`product-dressing-${groupIndex}-opt-${optIndex}`}
                                                  className="space-y-1.5"
                                                >
                                                  <div className="flex items-center justify-between gap-2 text-[13px] font-semibold text-foreground">
                                                    <span>{opt.name}</span>
                                                    {optPrice > 0 ? (
                                                      <span className="shrink-0 tabular-nums text-emerald-700 text-xs font-bold">
                                                        +${optPrice.toFixed(2)}
                                                      </span>
                                                    ) : null}
                                                  </div>
                                                  <div className="grid gap-1.5 grid-cols-1 sm:grid-cols-2">
                                                    {opt.subOptions.map(
                                                      (subOpt) => {
                                                        const isSubChecked =
                                                          pickedList.includes(
                                                            subOpt,
                                                          );
                                                        const isLimitReached =
                                                          !isSubChecked &&
                                                          maxSelect > 0 &&
                                                          totalChecked >=
                                                          maxSelect;
                                                        return (
                                                          <label
                                                            key={`${opt.name}-${subOpt}`}
                                                            className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-xs font-semibold transition-colors ${isSubChecked
                                                                ? "border-emerald-500 bg-emerald-50/40 text-emerald-950 cursor-pointer"
                                                                : isLimitReached
                                                                  ? "border-border bg-surface-muted text-muted-foreground cursor-not-allowed"
                                                                  : "border-border bg-surface text-foreground hover:border-emerald-300 cursor-pointer"
                                                              }`}
                                                          >
                                                            <input
                                                              type="checkbox"
                                                              checked={
                                                                isSubChecked
                                                              }
                                                              disabled={
                                                                isLimitReached
                                                              }
                                                              onChange={() =>
                                                                toggleProductDressingSubOption(
                                                                  groupIndex,
                                                                  optIndex,
                                                                  subOpt,
                                                                  maxSelect,
                                                                )
                                                              }
                                                              className="h-4 w-4 accent-emerald-600 shrink-0 rounded"
                                                            />
                                                            <span className="truncate">
                                                              {subOpt}
                                                            </span>
                                                          </label>
                                                        );
                                                      },
                                                    )}
                                                  </div>
                                                </div>
                                              );
                                            },
                                          )}
                                        </div>
                                      </AccordionContent>
                                    </AccordionItem>
                                  );
                                },
                              )}

                              {productCustomDataGroups.map(
                                (group, groupIndex) => {
                                  const value = `custom-${groupIndex}-${group.name}`;
                                  if (!columnSectionIds.includes(value))
                                    return null;
                                  return (
                                    <AccordionItem
                                      key={value}
                                      value={value}
                                      className={accordionItemClass}
                                    >
                                      <AccordionTrigger
                                        className={accordionTriggerClass}
                                      >
                                        {group.name}
                                      </AccordionTrigger>
                                      <AccordionContent
                                        className={accordionContentClass}
                                      >
                                        <div className="grid grid-cols-2 gap-2">
                                          {group.subChoices.map((choice) => {
                                            const selected =
                                              selectedCustomData[groupIndex] ===
                                              choice;
                                            return (
                                              <label
                                                key={`${group.name}-${choice}`}
                                                className={`flex items-center border p-3 rounded-lg cursor-pointer transition-colors ${selected
                                                  ? "border-violet-500 bg-violet-50/30"
                                                  : "border-border hover:border-violet-300"
                                                  }`}
                                              >
                                                <div className="flex-1 flex items-center gap-3 text-[14px] font-bold text-foreground">
                                                  <input
                                                    type="radio"
                                                    name={`custom-data-${groupIndex}-${group.name}`}
                                                    checked={selected}
                                                    onChange={() =>
                                                      toggleCustomDataChoice(
                                                        groupIndex,
                                                        choice,
                                                      )
                                                    }
                                                    className="w-4 h-4 accent-violet-500"
                                                  />
                                                  <span className="line-clamp-2 break-words">
                                                    {choice}
                                                  </span>
                                                </div>
                                              </label>
                                            );
                                          })}
                                        </div>
                                      </AccordionContent>
                                    </AccordionItem>
                                  );
                                },
                              )}

                              {productChoiceGroups.map((group, groupIndex) => {
                                const value = `choice-${groupIndex}-${group.name}`;
                                if (!columnSectionIds.includes(value))
                                  return null;
                                return (
                                  <AccordionItem
                                    key={value}
                                    value={value}
                                    className={accordionItemClass}
                                  >
                                    <AccordionTrigger
                                      className={accordionTriggerClass}
                                    >
                                      {group.name}
                                    </AccordionTrigger>
                                    <AccordionContent
                                      className={accordionContentClass}
                                    >
                                      <div className="grid grid-cols-1 gap-2">
                                        {group.subChoices.map((choice) => {
                                          const optName =
                                            getSubChoiceName(choice);
                                          const optPrice =
                                            Math.round(
                                              (Number(choice?.price) || 0) *
                                              100,
                                            ) / 100;
                                          const selected = (
                                            selectedProductChoices[
                                            groupIndex
                                            ] || []
                                          ).includes(optName);
                                          const subOptionsList = Array.isArray(choice?.subOptions)
                                            ? choice.subOptions
                                            : [];
                                          const activeSubOpt =
                                            selectedProductSubOptions[groupIndex]?.[optName] || "";
                                          return (
                                            <div key={`${group.name}-${optName}`} className="space-y-1.5">
                                              <label
                                                className={`flex items-center justify-between border p-3 rounded-lg cursor-pointer transition-colors ${selected
                                                  ? "border-primary bg-primary-soft"
                                                  : "border-border hover:border-primary/60"
                                                  }`}
                                              >
                                                <div className="flex-1 flex items-center gap-3 text-[14px] font-bold text-foreground min-w-0">
                                                  <input
                                                    type="checkbox"
                                                    checked={selected}
                                                    onChange={() =>
                                                      toggleProductSubChoice(
                                                        groupIndex,
                                                        optName,
                                                      )
                                                    }
                                                    className="w-4 h-4 accent-orange-500 shrink-0"
                                                  />
                                                  <span className="truncate">
                                                    {optName}
                                                  </span>
                                                </div>
                                                {optPrice > 0 ? (
                                                  <span className="shrink-0 text-[13px] font-bold tabular-nums text-foreground">
                                                    +${optPrice.toFixed(2)}
                                                  </span>
                                                ) : null}
                                              </label>
                                              {subOptionsList.length > 0 && (
                                                <div className="flex flex-wrap gap-2 pl-3">
                                                  {subOptionsList.map((subOpt) => {
                                                    const isSubSelected = selected && activeSubOpt === subOpt;
                                                    return (
                                                      <button
                                                        key={`${optName}-${subOpt}`}
                                                        type="button"
                                                        onClick={() =>
                                                          selectProductSubOption(
                                                            groupIndex,
                                                            optName,
                                                            subOpt,
                                                          )
                                                        }
                                                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${isSubSelected
                                                          ? "border-primary bg-primary-soft text-foreground"
                                                          : "border-border bg-surface text-foreground hover:border-primary/60"
                                                          }`}
                                                      >
                                                        <span
                                                          className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center shrink-0 ${isSubSelected
                                                            ? "border-primary"
                                                            : "border-border"
                                                            }`}
                                                        >
                                                          {isSubSelected ? (
                                                            <span className="h-2 w-2 rounded-full bg-primary" />
                                                          ) : null}
                                                        </span>
                                                        <span>{subOpt}</span>
                                                      </button>
                                                    );
                                                  })}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </AccordionContent>
                                  </AccordionItem>
                                );
                              })}

                              {hasAddons &&
                                columnSectionIds.includes("addons") && (
                                  <AccordionItem
                                    value="addons"
                                    className={accordionItemClass}
                                  >
                                    <AccordionTrigger
                                      className={accordionTriggerClass}
                                    >
                                      Addons
                                    </AccordionTrigger>
                                    <AccordionContent
                                      className={accordionContentClass}
                                    >
                                      <div className="flex min-w-0 overflow-hidden text-[10px] font-bold uppercase tracking-wider text-foreground mb-2 border-b border-border pb-2 px-1 gap-1">
                                        <div className="flex-1 min-w-0">
                                          Option
                                        </div>
                                        {!hideOptionQty && (
                                          <div className="w-20 shrink-0 text-center">
                                            Qty
                                          </div>
                                        )}
                                        {!hideOptionPrices && (
                                          <div className="w-14 shrink-0 text-center">
                                            Base
                                          </div>
                                        )}
                                        {!hideOptionPrices && (
                                          <div className="w-20 shrink-0 text-right">
                                            Total
                                          </div>
                                        )}
                                      </div>
                                      <div className="grid gap-3">
                                        {selectedProduct.addons.map((addon) => {
                                          const addonKey = getAddonKey(addon);
                                          const qty =
                                            addonQtyById[addonKey]?.qty || 0;
                                          const choicesByGroup =
                                            addonQtyById[addonKey]
                                              ?.choicesByGroup || {};
                                          const isChecked = qty > 0;
                                          const addonBasePrice =
                                            Number(addon.price) || 0;
                                          const taxAmount = calculateItemTax(
                                            selectedProduct,
                                            addonBasePrice,
                                          );
                                          const unitFinal =
                                            addonBasePrice + taxAmount;
                                          const lineTax = taxAmount * qty;
                                          const lineTotal = unitFinal * qty;
                                          const addonChoiceGroups =
                                            normalizeChoiceOptions(
                                              addon.choiceOptions,
                                            );

                                          return (
                                            <div
                                              key={addonKey}
                                              className={`border rounded-lg transition-colors ${isChecked
                                                ? "border-primary bg-primary-soft"
                                                : "border-border"
                                                }`}
                                            >
                                              <div
                                                onClick={
                                                  hideOptionQty
                                                    ? () =>
                                                      toggleHideQtyAddon(
                                                        addon,
                                                      )
                                                    : undefined
                                                }
                                                role={
                                                  hideOptionQty
                                                    ? "button"
                                                    : undefined
                                                }
                                                tabIndex={
                                                  hideOptionQty ? 0 : undefined
                                                }
                                                onKeyDown={
                                                  hideOptionQty
                                                    ? (e) => {
                                                      if (
                                                        e.key === "Enter" ||
                                                        e.key === " "
                                                      ) {
                                                        e.preventDefault();
                                                        toggleHideQtyAddon(
                                                          addon,
                                                        );
                                                      }
                                                    }
                                                    : undefined
                                                }
                                                className={`flex items-center p-3 ${hideOptionQty ? "cursor-pointer select-none" : ""}`}
                                              >
                                                {hideOptionQty && (
                                                  <span
                                                    className={`mr-2 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${isChecked
                                                      ? "border-zinc-900 bg-zinc-900 text-white"
                                                      : "border-zinc-400 bg-white text-transparent"
                                                      }`}
                                                  >
                                                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                                                  </span>
                                                )}
                                                <div
                                                  className={`flex-1 min-w-0 overflow-hidden text-[13px] font-bold ${isChecked ? "text-foreground" : "text-foreground"}`}
                                                >
                                                  <div className="line-clamp-2 break-words">
                                                    {addon.name}
                                                  </div>
                                                  {addon.fromCategory ? (
                                                    <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-foreground">
                                                      Linked from category
                                                    </span>
                                                  ) : null}
                                                </div>
                                                {!hideOptionQty && (
                                                  <div className="w-20 shrink-0 flex items-center justify-center gap-1">
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setAddonQty(
                                                          addon,
                                                          qty - 1,
                                                        )
                                                      }
                                                      className="w-8 h-8 rounded border bg-surface-muted flex items-center justify-center text-foreground hover:bg-surface-muted"
                                                      aria-label={`Decrease ${addon.name}`}
                                                    >
                                                      <Minus className="w-3.5 h-3.5" />
                                                    </button>
                                                    <span className="w-5 text-center font-bold text-sm text-foreground">
                                                      {qty}
                                                    </span>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setAddonQty(
                                                          addon,
                                                          qty + 1,
                                                        )
                                                      }
                                                      className="w-8 h-8 rounded border bg-surface-muted flex items-center justify-center text-foreground hover:bg-surface-muted"
                                                      aria-label={`Increase ${addon.name}`}
                                                    >
                                                      <Plus className="w-3.5 h-3.5" />
                                                    </button>
                                                  </div>
                                                )}
                                                {!hideOptionPrices && (
                                                  <div className="w-14 text-center font-bold text-[12px] text-foreground">
                                                    +${addon.price.toFixed(2)}
                                                  </div>
                                                )}
                                                {!hideOptionPrices && (
                                                  <div className="w-20 text-right font-bold text-[13px] text-foreground">
                                                    +$
                                                    {(qty > 0
                                                      ? lineTotal
                                                      : unitFinal
                                                    ).toFixed(2)}
                                                  </div>
                                                )}
                                              </div>
                                              <div className="px-3 pb-2">
                                                {/* <IngredientChips
                                          ingredients={addon.ingredients}
                                          label="Addon includes"
                                          compact
                                        /> */}
                                              </div>
                                              {addonChoiceGroups.length > 0 && (
                                                <div className="px-3 pb-3 pt-1 space-y-4 border-t border-border">
                                                  {qty <= 0 ? (
                                                    <p className="text-[11px] font-semibold text-muted-foreground">
                                                      Set addon quantity above to choose options
                                                    </p>
                                                  ) : null}
                                                  {addonChoiceGroups.map(
                                                    (group, groupIndex) => {
                                                      const qtyMap =
                                                        normalizeAddonChoiceQtyMap(
                                                          choicesByGroup[
                                                          groupIndex
                                                          ],
                                                        );
                                                      const selectedTotal =
                                                        sumAddonChoiceQtyMap(
                                                          qtyMap,
                                                        );
                                                      const mismatch =
                                                        qty > 0 &&
                                                        selectedTotal !== qty;
                                                      const over =
                                                        selectedTotal > qty;
                                                      return (
                                                        <div
                                                          key={`${addonKey}-${group.name}-${groupIndex}`}
                                                          className="space-y-2"
                                                        >
                                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <span className="text-[12px] font-bold text-foreground">
                                                              {group.name}
                                                            </span>
                                                            <span
                                                              className={`text-[11px] font-bold tabular-nums ${mismatch
                                                                ? "text-destructive"
                                                                : selectedTotal ===
                                                                  qty &&
                                                                  qty > 0
                                                                  ? "text-emerald-600"
                                                                  : "text-muted-foreground"
                                                                }`}
                                                            >
                                                              {selectedTotal} /{" "}
                                                              {qty} selected
                                                            </span>
                                                          </div>
                                                          <div className="grid grid-cols-1 gap-2">
                                                            {group.subChoices.map(
                                                              (choice) => {
                                                                const optName =
                                                                  getSubChoiceName(
                                                                    choice,
                                                                  );
                                                                const optPrice =
                                                                  Math.round(
                                                                    (Number(
                                                                      choice?.price,
                                                                    ) ||
                                                                      0) *
                                                                    100,
                                                                  ) / 100;
                                                                const subQty =
                                                                  Number(
                                                                    qtyMap[
                                                                    optName
                                                                    ],
                                                                  ) || 0;
                                                                const others =
                                                                  selectedTotal -
                                                                  subQty;
                                                                const maxForSub =
                                                                  Math.max(
                                                                    0,
                                                                    qty -
                                                                    Math.max(
                                                                      0,
                                                                      others,
                                                                    ),
                                                                  );
                                                                const canDecrease =
                                                                  qty > 0 &&
                                                                  subQty > 0;
                                                                const canIncrease =
                                                                  qty > 0 &&
                                                                  subQty <
                                                                  maxForSub;
                                                                return (
                                                                  <div
                                                                    key={`${addonKey}-${group.name}-${optName}`}
                                                                    className={`flex flex-wrap items-center justify-between gap-2 border p-2.5 rounded-lg transition-colors ${subQty > 0
                                                                      ? "border-primary bg-primary-soft"
                                                                      : "border-border"
                                                                      } ${qty <= 0 ? "opacity-50" : ""}`}
                                                                  >
                                                                    <span className="flex-1 min-w-0 text-[13px] font-bold text-foreground line-clamp-2 break-words">
                                                                      {formatAddonSubChoiceLabel(
                                                                        choice,
                                                                      )}
                                                                      {optPrice >
                                                                        0 &&
                                                                        subQty > 1
                                                                        ? ` ×${subQty}`
                                                                        : ""}
                                                                    </span>
                                                                    <div className="w-20 shrink-0 flex items-center justify-center gap-1">
                                                                      <button
                                                                        type="button"
                                                                        disabled={
                                                                          !canDecrease
                                                                        }
                                                                        onClick={() =>
                                                                          setAddonSubChoiceQty(
                                                                            addonKey,
                                                                            addon,
                                                                            groupIndex,
                                                                            optName,
                                                                            subQty -
                                                                            1,
                                                                          )
                                                                        }
                                                                        className="w-8 h-8 rounded border bg-surface-muted flex items-center justify-center text-foreground hover:bg-surface-muted disabled:opacity-40"
                                                                        aria-label={`Decrease ${optName}`}
                                                                      >
                                                                        <Minus className="w-3.5 h-3.5" />
                                                                      </button>
                                                                      <span className="w-5 text-center font-bold text-sm text-foreground">
                                                                        {
                                                                          subQty
                                                                        }
                                                                      </span>
                                                                      <button
                                                                        type="button"
                                                                        disabled={
                                                                          !canIncrease
                                                                        }
                                                                        onClick={() =>
                                                                          setAddonSubChoiceQty(
                                                                            addonKey,
                                                                            addon,
                                                                            groupIndex,
                                                                            optName,
                                                                            subQty +
                                                                            1,
                                                                          )
                                                                        }
                                                                        className="w-8 h-8 rounded border bg-surface-muted flex items-center justify-center text-foreground hover:bg-surface-muted disabled:opacity-40"
                                                                        aria-label={`Increase ${optName}`}
                                                                      >
                                                                        <Plus className="w-3.5 h-3.5" />
                                                                      </button>
                                                                    </div>
                                                                  </div>
                                                                );
                                                              },
                                                            )}
                                                          </div>
                                                          {mismatch ? (
                                                            <p className="text-[11px] font-semibold text-destructive">
                                                              {over
                                                                ? `Too many selections (${selectedTotal}). Must equal addon qty (${qty}).`
                                                                : `Select more options (${selectedTotal} of ${qty}). Nested choices must match addon quantity.`}
                                                            </p>
                                                          ) : null}
                                                        </div>
                                                      );
                                                    },
                                                  )}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </AccordionContent>
                                  </AccordionItem>
                                )}
                            </>
                          )}
                        </Accordion>
                      </div>
                    ))}
                    {showDraftColumn && (
                      <div className="h-full min-w-0 min-h-0 overflow-y-scroll custom-scrollbar [scrollbar-gutter:stable]">
                        <div className="rounded border border-border bg-surface overflow-hidden">
                          <div className="flex items-center justify-between border-b border-border bg-surface-muted px-3 py-2.5">
                            <span className="text-sm font-bold text-foreground">
                              Customized Items
                            </span>
                            <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-black text-primary-foreground">
                              {draftCustomizations.length}
                            </span>
                          </div>
                          <div className="space-y-2 p-2.5">
                            {draftCustomizations.map((draft, dIdx) => {
                              const isActiveDraft = activeDraftId === draft.id;
                              return (
                                <div
                                  key={draft.id}
                                  onClick={() => handleLoadDraftIntoModal(draft)}
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      e.preventDefault();
                                      handleLoadDraftIntoModal(draft);
                                    }
                                  }}
                                  className={`cursor-pointer rounded-lg border-2 p-2.5 transition-colors ${isActiveDraft
                                    ? "border-primary bg-primary-soft"
                                    : "border-border bg-surface-muted/60 hover:border-primary/50"
                                    }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <p className="text-xs font-extrabold text-foreground">
                                        #{dIdx + 1} · {draft.title}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleRemoveDraftCustomization(draft.id);
                                      }}
                                      className="rounded border border-destructive/30 bg-destructive-soft p-1 text-destructive hover:bg-destructive hover:text-white"
                                      aria-label={`Remove section ${dIdx + 1}`}
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                  {Array.isArray(draft.groups) &&
                                    draft.groups.length > 0 ? (
                                    <div className="mt-2 space-y-1 border-t border-border/60 pt-2">
                                      {draft.groups.map((grp, gIdx) => (
                                        <div
                                          key={`${draft.id}-grp-${gIdx}`}
                                          className="text-[11px] leading-snug"
                                        >
                                          <span className="font-bold text-foreground">
                                            {grp.label}:
                                          </span>{" "}
                                          <span className="text-muted-foreground">
                                            {grp.value}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : draft.details ? (
                                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                                      {draft.details}
                                    </p>
                                  ) : null}
                                  <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-1.5 text-[11px] font-bold">
                                    <span className="text-muted-foreground">
                                      {isActiveDraft
                                        ? "Editing in form"
                                        : "Click to edit"}
                                    </span>
                                    <span className="tabular-nums text-foreground">
                                      ${Number(draft.total || 0).toFixed(2)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className={`p-4 bg-surface-muted border-t border-border shrink-0 rounded-b-2xl ${totalColumnCount === 1
                    ? "flex flex-col gap-2.5"
                    : "flex flex-wrap gap-3"
                    }`}
                >
                  {totalColumnCount === 1 ? (
                    <>
                      {hideOptionQty && !editingCartItem && !isOffer ? (
                        <Button
                          type="button"
                          onClick={() =>
                            addModifiedItemToCart({ saveAsDraft: true })
                          }
                          variant="outline"
                          className="w-full h-11 border-2 border-primary bg-surface font-bold text-primary hover:bg-primary-soft cursor-pointer shadow-none"
                        >
                          <Plus className="mr-1.5 h-4 w-4 shrink-0" />
                          <span>
                            {activeDraftId
                              ? "Update Section & New"
                              : "Add & Customize Another"}
                          </span>
                        </Button>
                      ) : null}
                      <div className="flex gap-2.5 w-full">
                        <Button
                          onClick={closeOptionsModal}
                          variant="outline"
                          className="flex-1 h-12 border-border font-bold text-white cursor-pointer bg-destructive shadow-none hover:bg-destructive-hover hover:text-white"
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={() => addModifiedItemToCart()}
                          className="flex-1 h-12 bg-primary hover:bg-primary-hover text-white font-bold cursor-pointer shadow-none"
                        >
                          {editingCartItem
                            ? "Update Item"
                            : hideOptionQty && !isOffer
                              ? (() => {
                                const draftCount = draftCustomizations.length;
                                const hasActiveNew =
                                  !activeDraftId && hasCurrentModalSelection();
                                const totalSections =
                                  draftCount + (hasActiveNew ? 1 : 0);
                                return totalSections > 0
                                  ? `Add to Cart (${totalSections})`
                                  : "Add to Cart";
                              })()
                              : "Add to Cart"}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <Button
                        onClick={closeOptionsModal}
                        variant="outline"
                        className="flex-1 min-w-[120px] h-12 border-border font-bold text-white cursor-pointer bg-destructive shadow-none hover:bg-destructive-hover hover:text-white"
                      >
                        Cancel
                      </Button>
                      {hideOptionQty && !editingCartItem && !isOffer ? (
                        <Button
                          type="button"
                          onClick={() =>
                            addModifiedItemToCart({ saveAsDraft: true })
                          }
                          variant="outline"
                          className="flex-1 min-w-[200px] h-12 border-2 border-primary bg-surface font-bold text-primary hover:bg-primary-soft cursor-pointer shadow-none whitespace-nowrap px-4"
                        >
                          <Plus className="mr-1.5 h-4 w-4 shrink-0" />
                          <span>
                            {activeDraftId
                              ? "Update Section & New"
                              : "Add & Customize Another"}
                          </span>
                        </Button>
                      ) : null}
                      <Button
                        onClick={() => addModifiedItemToCart()}
                        className="flex-1 min-w-[160px] h-12 bg-primary hover:bg-primary-hover text-white font-bold cursor-pointer shadow-none whitespace-nowrap px-4"
                      >
                        {editingCartItem
                          ? "Update Item"
                          : hideOptionQty && !isOffer
                            ? (() => {
                              const draftCount = draftCustomizations.length;
                              const hasActiveNew =
                                !activeDraftId && hasCurrentModalSelection();
                              const totalSections =
                                draftCount + (hasActiveNew ? 1 : 0);
                              return totalSections > 0
                                ? `Add to Cart (${totalSections} ${totalSections === 1 ? "section" : "sections"})`
                                : "Add to Cart";
                            })()
                            : "Add to Cart"}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

      {/* ADD CUSTOM ITEM MODAL */}
      {customExtraModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto p-4 bg-zinc-900/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl w-full max-w-md max-h-[calc(100dvh-1rem)] shadow-2xl flex flex-col overflow-hidden">
            <div className="p-5 border-b border-border bg-surface-muted flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-foreground">
                  Add custom item
                </h3>
                <p className="text-sm font-medium text-muted-foreground mt-0.5">
                  For {customExtraModal.name}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCustomExtraModal}
                className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-muted-foreground hover:bg-surface-muted"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
              <div className="space-y-1.5">
                <label
                  htmlFor="pos-cart-custom-extra-name"
                  className="text-[12px] font-bold text-foreground block"
                >
                  Name <span className="text-destructive">*</span>
                </label>
                <Input
                  id="pos-cart-custom-extra-name"
                  value={customExtraName}
                  onChange={(e) => setCustomExtraName(e.target.value)}
                  maxLength={80}
                  placeholder="e.g. Extra cheese slice"
                  className="h-11 bg-surface"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="pos-cart-custom-extra-price"
                    className="text-[12px] font-bold text-foreground block"
                  >
                    Price <span className="text-destructive">*</span>
                  </label>
                  <Input
                    id="pos-cart-custom-extra-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={customExtraPrice}
                    onChange={(e) => setCustomExtraPrice(e.target.value)}
                    placeholder="0.00"
                    className="h-11 bg-surface"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="pos-cart-custom-extra-qty"
                    className="text-[12px] font-bold text-foreground block"
                  >
                    Qty <span className="text-destructive">*</span>
                  </label>
                  <Input
                    id="pos-cart-custom-extra-qty"
                    type="number"
                    min="1"
                    max="99"
                    step="1"
                    value={customExtraQty}
                    onChange={(e) => setCustomExtraQty(e.target.value)}
                    placeholder="1"
                    className="h-11 bg-surface"
                  />
                </div>
              </div>
              {(() => {
                const unit = Number(customExtraPrice);
                const qty = Math.floor(Number(customExtraQty));
                const hasUnit =
                  Number.isFinite(unit) && unit >= 0 && customExtraPrice !== "";
                const hasQty = Number.isFinite(qty) && qty >= 1;
                if (!hasUnit || !hasQty) return null;
                const total = Math.round(unit * qty * 100) / 100;
                const nameLabel =
                  String(customExtraName || "").trim() || "Custom item";
                return (
                  <div className="rounded-xl border border-primary/20 bg-primary-soft px-3 py-2.5 text-sm">
                    <p className="font-semibold text-foreground truncate">
                      {nameLabel}
                    </p>
                    <p className="mt-0.5 text-muted-foreground font-medium">
                      ${unit.toFixed(2)} × {qty} ={" "}
                      <span className="font-bold text-foreground">
                        ${total.toFixed(2)}
                      </span>
                    </p>
                  </div>
                );
              })()}
            </div>
            <div className="p-4 bg-surface-muted border-t border-border flex gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={closeCustomExtraModal}
                className="flex-1 h-11 border-border font-bold text-foreground shadow-none"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={submitCustomExtraModal}
                className="flex-1 h-11 bg-primary hover:bg-primary-hover text-white font-bold shadow-none"
              >
                Add
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* CLEAR ORDER CONFIRMATION MODAL */}
      {isClearOrderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl p-6 w-full max-w-sm shadow-xl text-center">
            <div className="w-12 h-12 rounded-full bg-destructive-soft mx-auto flex items-center justify-center mb-4">
              <Trash2 className="w-6 h-6 text-primary-foreground" />
            </div>
            <h3 className="text-xl font-black text-foreground mb-2">
              Clear Order?
            </h3>
            <p className="text-muted-foreground font-medium mb-6">
              Are you sure you want to remove all items from the current order?
              This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <Button
                variant="outline"
                className="flex-1 font-bold border-border"
                onClick={() => setIsClearOrderModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                className="flex-1 bg-destructive hover:bg-destructive-hover text-white font-bold"
                onClick={handleClearOrder}
              >
                Clear All
              </Button>
            </div>
          </div>
        </div>
      )}

      {seatReleaseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl w-full max-w-md shadow-2xl">
            <div className="p-5 border-b border-border">
              <h2 className="text-lg font-bold text-foreground">
                Release {seatReleaseTarget.label}?
              </h2>
              <p className="text-sm font-semibold text-muted-foreground mt-1">
                {seatReleaseTarget.label} is paid. Release only this seat so
                other guests can keep dining? The table will stay open.
              </p>
            </div>
            <div className="p-5 flex gap-2">
              <Button
                variant="outline"
                disabled={isReleasingSeat}
                onClick={() => setSeatReleaseTarget(null)}
                className="flex-1 h-12 rounded-xl font-bold border-border text-foreground shadow-none"
              >
                Not now
              </Button>
              <Button
                disabled={isReleasingSeat}
                onClick={confirmReleaseSeat}
                className="flex-1 h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-none"
              >
                {isReleasingSeat ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  `Yes, release ${seatReleaseTarget.label}`
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {isReleaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl w-full max-w-md shadow-2xl">
            <div className="p-5 border-b border-border">
              <h2 className="text-lg font-bold text-foreground">
                Release Table?
              </h2>
              <p className="text-sm font-semibold text-muted-foreground mt-1">
                Payment is complete
                {sessionData?.tableNumber
                  ? ` for ${sessionData.tableNumber}`
                  : ""}
                {sessionData?.floorName ? ` on ${sessionData.floorName}` : ""}.
                Do you want to release this table now?
              </p>
            </div>
            <div className="p-5 flex gap-2">
              <Button
                variant="outline"
                disabled={isReleasingTable}
                onClick={() => setIsReleaseModalOpen(false)}
                className="flex-1 h-12 rounded-xl font-bold border-border text-foreground shadow-none text-xs sm:text-sm"
              >
                Stay on Order
              </Button>
              <Button
                variant="outline"
                disabled={isReleasingTable}
                onClick={() => handleReleaseTable(false)}
                className="flex-1 h-12 rounded-xl font-bold border-border text-foreground shadow-none text-xs sm:text-sm"
              >
                No, Go to Floor
              </Button>
              <Button
                disabled={isReleasingTable}
                onClick={() => handleReleaseTable(true)}
                className="flex-1 h-12 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold shadow-none text-xs sm:text-sm"
              >
                {isReleasingTable ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  "Yes, Release"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      <SplitPrintBillModal
        isOpen={isSplitPrintModalOpen}
        onClose={() => setIsSplitPrintModalOpen(false)}
        order={activeOrder}
        onConfirmSlips={handleConfirmSplitPrintSlips}
      />

      {/* Shift Item Modal */}
      {shiftTargetItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-surface p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-foreground">
                  Shift Item: {shiftTargetItem.name}
                </h3>
                <p className="text-sm font-semibold text-muted-foreground mt-1">
                  Currently on {formatSeatAccordionLabel(normalizeCartSeatNumber(shiftTargetItem.seatNumber))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShiftTargetItem(null)}
                className="p-1.5 text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {Number(shiftTargetItem.qty) > 1 && (
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface-muted px-4 py-3">
                <span className="text-sm font-bold text-foreground">
                  Quantity to shift (of {shiftTargetItem.qty})
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShiftQty((q) => Math.max(1, q - 1))}
                    className="h-9 w-9 rounded-lg bg-surface border border-border text-base font-bold text-foreground"
                  >
                    -
                  </button>
                  <span className="w-7 text-center text-base font-black text-foreground">
                    {shiftQty}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setShiftQty((q) =>
                        Math.min(Number(shiftTargetItem.qty) || 1, q + 1),
                      )
                    }
                    className="h-9 w-9 rounded-lg bg-surface border border-border text-base font-bold text-foreground"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setShiftTab("SAME_TABLE");
                  setShiftTargetTableId("");
                  setShiftTargetSessionId("");
                }}
                className={`py-4 rounded-xl text-sm font-extrabold border transition-colors ${shiftTab === "SAME_TABLE"
                  ? "move-option-active bg-primary text-white border-primary"
                  : "bg-surface-muted text-foreground border-border"
                  }`}
              >
                Same Table Seat
              </button>
              <button
                type="button"
                onClick={() => {
                  setShiftTab("OTHER_TABLE");
                  if (!floorSnapshot.tables.length) loadFloorSnapshot();
                }}
                className={`py-4 rounded-lg text-xs font-extrabold border transition-colors ${shiftTab === "OTHER_TABLE"
                  ? "move-option-active bg-primary text-white border-primary"
                  : "bg-surface-muted text-foreground border-border"
                  }`}
              >
                Another Table / Party
              </button>
            </div>

            {shiftTab === "SAME_TABLE" ? (
              <div className="space-y-2">
                <p className="text-xs font-bold text-muted-foreground">Select target seat:</p>
                <div className="flex flex-wrap gap-2">
                  {[null, ...sessionSeatNumbers].map((seatNo) => {
                    const isCurrent =
                      normalizeCartSeatNumber(shiftTargetItem.seatNumber) === seatNo;
                    const isSettledOrReleased =
                      activeOrder &&
                      (isSeatSettled(activeOrder.paymentSplits, seatNo, activeOrder) ||
                        isSeatReleased(activeOrder.releasedSeats, seatNo));
                    const disabled = isCurrent || isSettledOrReleased;
                    const selected = shiftTargetSeat === seatNo;
                    return (
                      <button
                        key={seatNo == null ? "table" : seatNo}
                        type="button"
                        disabled={disabled}
                        onClick={() => setShiftTargetSeat(seatNo)}
                        className={`px-5 py-3 rounded-lg text-[14px] font-bold border transition-colors ${disabled
                          ? "bg-surface-muted text-muted-foreground border-border cursor-not-allowed opacity-50"
                          : selected
                            ? "move-option-active bg-indigo-600 text-white border-indigo-700"
                            : "bg-surface text-foreground border-border hover:bg-surface-muted"
                          }`}
                      >
                        {formatSeatAccordionLabel(seatNo)}
                        {isCurrent ? " (Current)" : isSettledOrReleased ? " (Paid)" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
                {isLoadingFloorSnapshot ? (
                  <div className="flex items-center justify-center py-6 text-muted-foreground text-xs font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Loading floor tables...
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-muted-foreground">
                        Select target table:
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {floorSnapshot.tables.map((t) => {
                          const tblId = String(t.id);
                          const tblSessions = floorSnapshot.sessions.filter(
                            (s) =>
                              String(s.tableId) === tblId ||
                              (s.linkedTableIds || []).includes(tblId),
                          );
                          const freeSeats = Array.isArray(t.freeSeats) ? t.freeSeats : [];
                          const isSelected = shiftTargetTableId === tblId;
                          return (
                            <button
                              key={tblId}
                              type="button"
                              onClick={() => {
                                setShiftTargetTableId(tblId);
                                const otherSess = tblSessions.find(
                                  (s) => String(s.id) !== String(sessionId),
                                );
                                setShiftTargetSessionId(otherSess ? String(otherSess.id) : "");
                                setShiftLinkOverflow(false);
                                setShiftTargetSeat(
                                  freeSeats[0] ?? (otherSess?.occupiedSeats?.[0] ?? 1),
                                );
                              }}
                              className={`p-3 rounded-lg border-2 text-left transition-colors ${isSelected
                                ? "move-option-active border-indigo-600 bg-indigo-50"
                                : "border-border bg-surface hover:bg-surface-muted"
                                }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-foreground">
                                  {t.tableNumber}
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-1.5 py-1 rounded ${tblSessions.length > 0
                                    ? "bg-primary-soft text-primary"
                                    : "bg-emerald-100 text-emerald-800"
                                    }`}
                                >
                                  {tblSessions.length > 0
                                    ? `${tblSessions.length} Open`
                                    : "Empty"}
                                </span>
                              </div>
                              <p className="text-[11px] font-semibold text-muted-foreground mt-1">
                                {freeSeats.length} of {t.seats} seats free
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {shiftTargetTableId && (
                      <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-2.5">
                        {(() => {
                          const tbl = floorSnapshot.tables.find(
                            (t) => String(t.id) === shiftTargetTableId,
                          );
                          const tblSessions = floorSnapshot.sessions.filter(
                            (s) =>
                              (String(s.tableId) === shiftTargetTableId ||
                                (s.linkedTableIds || []).includes(shiftTargetTableId)) &&
                              String(s.id) !== String(sessionId),
                          );
                          const freeSeats = Array.isArray(tbl?.freeSeats)
                            ? tbl.freeSeats
                            : [];
                          const chosenSess = tblSessions.find(
                            (s) => String(s.id) === shiftTargetSessionId,
                          );
                          const seatOptions = chosenSess
                            ? Array.isArray(chosenSess.occupiedSeats) &&
                              chosenSess.occupiedSeats.length > 0
                              ? [null, ...chosenSess.occupiedSeats]
                              : [
                                null,
                                ...Array.from(
                                  { length: Math.max(1, chosenSess.guestCount || 1) },
                                  (_, i) => i + 1,
                                ),
                              ]
                            : freeSeats.length > 0
                              ? freeSeats
                              : Array.from(
                                { length: Math.max(1, tbl?.seats || 1) },
                                (_, i) => i + 1,
                              );

                          return (
                            <>
                              {tblSessions.length > 0 && (
                                <div className="space-y-1">
                                  <p className="text-[12px] font-bold text-muted-foreground">
                                    Target party / new order:
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {tblSessions.map((s, idx) => (
                                      <button
                                        key={String(s.id)}
                                        type="button"
                                        onClick={() => {
                                          setShiftTargetSessionId(String(s.id));
                                          setShiftLinkOverflow(false);
                                        }}
                                        className={`px-5 py-2 rounded text-[13px] font-bold border transition-colors ${shiftTargetSessionId === String(s.id)
                                          ? "move-option-active bg-indigo-600 text-white border-indigo-700"
                                          : "bg-surface text-foreground border-border"
                                          }`}
                                      >
                                        Party {idx + 1} {s.orderNumber ? `#${s.orderNumber}` : ""}
                                      </button>
                                    ))}
                                    {freeSeats.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setShiftTargetSessionId("");
                                          setShiftLinkOverflow(false);
                                          setShiftTargetSeat(freeSeats[0]);
                                        }}
                                        className={`px-5 py-2 rounded text-[11px] font-bold border transition-colors ${!shiftTargetSessionId && !shiftLinkOverflow
                                          ? "move-option-active bg-emerald-600 text-white border-emerald-700"
                                          : "bg-surface text-emerald-800 border-emerald-300"
                                          }`}
                                      >
                                        + New Order (Empty Seat)
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}

                              {!shiftTargetSessionId && freeSeats.length > 0 && (
                                <label className="flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer pt-1">
                                  <input
                                    type="checkbox"
                                    checked={shiftLinkOverflow}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      setShiftLinkOverflow(checked);
                                      if (checked) {
                                        setShiftTargetSeat(
                                          Math.max(...sessionSeatNumbers, seatCount) + 1,
                                        );
                                      } else {
                                        setShiftTargetSeat(freeSeats[0] ?? 1);
                                      }
                                    }}
                                  />
                                  <span>
                                    Link as overflow seat (keep same Order #
                                    {activeOrder?.orderNumber || ""})
                                  </span>
                                </label>
                              )}

                              {!shiftLinkOverflow && (
                                <div className="space-y-1">
                                  <p className="text-[11px] font-bold text-muted-foreground">
                                    Target seat:
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {seatOptions.map((sNo) => (
                                      <button
                                        key={sNo == null ? "table" : sNo}
                                        type="button"
                                        onClick={() => setShiftTargetSeat(sNo)}
                                        className={`px-5 py-2 rounded text-sm font-bold border transition-colors ${shiftTargetSeat === sNo
                                          ? "move-option-active bg-indigo-600 text-white border-indigo-700"
                                          : "bg-surface text-foreground border-border"
                                          }`}
                                      >
                                        {formatSeatAccordionLabel(sNo)}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShiftTargetItem(null)}
                className="flex-1 h-11 font-bold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isShiftingItem}
                onClick={handleConfirmShiftItem}
                className="flex-1 h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                {isShiftingItem ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "Confirm Shift"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* New Order (Same Table) Modal */}
      {isSeatNewCustomerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-surface p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-foreground">
                  New Order for Same Table
                </h3>
                <p className="text-sm font-semibold text-muted-foreground mt-1">
                  Creates a separate order number, KOT &amp; bill on empty seat(s).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSeatNewCustomerOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const primaryId = currentPrimaryTableId;
              const tbl = floorSnapshot.tables.find(
                (t) => String(t.id) === primaryId,
              );
              const free = Array.isArray(tbl?.freeSeats) ? tbl.freeSeats : [];
              const maxCount = free.length;
              const count = Math.min(maxCount, Math.max(0, Number(newCustomerCount) || 0));
              const assignedPreview = free.slice(0, count);

              return (
                <div className="space-y-4">
                  {maxCount === 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                      <p className="text-sm font-bold text-amber-900">
                        No empty seats remaining on this table.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full h-11 text-sm font-bold border-amber-300 bg-surface text-amber-900 hover:bg-amber-100"
                        onClick={() => {
                          setIsSeatNewCustomerOpen(false);
                          void handleOpenAdjustSeatsModal();
                        }}
                      >
                        <Settings2 className="w-4 h-4 mr-1.5" />
                        Adjust Table Seats
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-foreground">
                          How many new customers are sitting at this table?
                        </p>
                        <p className="text-xs font-semibold text-muted-foreground">
                          {maxCount} empty {maxCount === 1 ? "seat" : "seats"} available
                        </p>
                      </div>
                      <div className="flex items-center justify-center gap-6 rounded-xl border border-border bg-surface-muted py-4">
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.max(1, count - 1);
                            setNewCustomerCount(next);
                            setNewCustomerSeats(free.slice(0, next));
                          }}
                          disabled={count <= 1}
                          className="h-12 w-12 rounded-xl border border-border bg-surface flex items-center justify-center text-foreground hover:bg-surface-muted disabled:opacity-40"
                          aria-label="Decrease customers"
                        >
                          <Minus className="w-5 h-5" />
                        </button>
                        <div className="text-center min-w-20">
                          <div className="text-3xl font-black text-foreground tabular-nums">
                            {count}
                          </div>
                          <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            of {maxCount}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.min(maxCount, count + 1);
                            setNewCustomerCount(next);
                            setNewCustomerSeats(free.slice(0, next));
                          }}
                          disabled={count >= maxCount}
                          className="h-12 w-12 rounded-xl border border-border bg-surface flex items-center justify-center text-foreground hover:bg-surface-muted disabled:opacity-40"
                          aria-label="Increase customers"
                        >
                          <Plus className="w-5 h-5" />
                        </button>
                      </div>
                      {assignedPreview.length > 0 && (
                        <p className="text-center text-sm font-semibold text-emerald-700">
                          Will assign:{" "}
                          {assignedPreview.map((s) => `Seat ${s}`).join(", ")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsSeatNewCustomerOpen(false)}
                className="flex-1 h-12 text-base font-bold"
              >
                Close
              </Button>
              <Button
                type="button"
                disabled={
                  isSeatingNewCustomer ||
                  (currentTableSnapshot?.freeSeats?.length || 0) === 0 ||
                  newCustomerCount < 1
                }
                onClick={handleSeatNewCustomerFromOrder}
                className="flex-1 h-12 text-base bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {isSeatingNewCustomer ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  "Start New Order"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Adjust Table Seats & Guests Modal */}
      {isAdjustSeatsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-surface p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-foreground">
                  Adjust Table Seats
                </h3>
                <p className="text-sm font-semibold text-muted-foreground mt-1">
                  Update total seats on this table or guests for this order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAdjustSeatsOpen(false)}
                className="p-1.5 text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-surface-muted p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-extrabold text-foreground">
                    Table Total Seats
                  </p>
                  <p className="text-xs font-medium text-muted-foreground mt-0.5">
                    Total seats available on this table
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustTableSeats((n) => Math.max(1, n - 1))
                    }
                    className="h-11 w-11 rounded-xl border border-border bg-surface flex items-center justify-center text-foreground hover:bg-surface-muted"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center text-2xl font-black text-foreground tabular-nums">
                    {adjustTableSeats}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAdjustTableSeats((n) => n + 1)}
                    className="h-11 w-11 rounded-xl border border-border bg-surface flex items-center justify-center text-foreground hover:bg-surface-muted"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface-muted p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-extrabold text-foreground">
                    Guests in This Order
                  </p>
                  <p className="text-xs font-medium text-muted-foreground mt-0.5">
                    Number of guests on this party&apos;s bill
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustGuestCount((n) => Math.max(1, n - 1))
                    }
                    className="h-11 w-11 rounded-xl border border-border bg-surface flex items-center justify-center text-foreground hover:bg-surface-muted"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center text-2xl font-black text-foreground tabular-nums">
                    {adjustGuestCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAdjustGuestCount((n) => n + 1)}
                    className="h-11 w-11 rounded-xl border border-border bg-surface flex items-center justify-center text-foreground hover:bg-surface-muted"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAdjustSeatsOpen(false)}
                className="flex-1 h-12 text-base font-bold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isSavingSeatAdjust}
                onClick={handleSaveAdjustSeats}
                className="flex-1 h-12 text-base bg-primary hover:bg-primary-hover text-white font-bold"
              >
                {isSavingSeatAdjust ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  "Save Seats"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Move Whole Order Modal */}
      {isMoveOrderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-surface p-6 shadow-xl space-y-5 max-h-[95vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-black text-foreground">
                  Move Order{" "}
                  {activeOrder?.orderNumber ? `#${activeOrder.orderNumber}` : ""}
                </h3>
                <p className="text-sm font-semibold text-muted-foreground mt-1">
                  Move all unsettled items to another table, seat, or open order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMoveOrderOpen(false)}
                className="p-2 border rounded text-white bg-destructive hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isLoadingFloorSnapshot ? (
              <div className="flex justify-center py-6">
                <Loader2 className="w-6 h-6 animate-spin text-secondary-foreground" />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 max-h-70 overflow-y-auto pr-1">
                  {floorSnapshot.tables.map((t) => {
                    const tblId = String(t.id);
                    const tblSessions = floorSnapshot.sessions.filter(
                      (s) =>
                        String(s.tableId) === tblId ||
                        (s.linkedTableIds || []).includes(tblId),
                    );
                    const freeSeats = Array.isArray(t.freeSeats) ? t.freeSeats : [];
                    const isSelected = moveTargetTableId === tblId;
                    return (
                      <button
                        key={tblId}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setMoveTargetTableId(tblId);
                          const otherSess = tblSessions.find(
                            (s) => String(s.id) !== String(sessionId),
                          );
                          setMoveTargetSessionId(
                            otherSess ? String(otherSess.id) : "",
                          );
                          setMoveTargetSeat(
                            freeSeats[0] ?? (otherSess?.occupiedSeats?.[0] ?? 1),
                          );
                        }}
                        className={`p-2.5 rounded-lg border text-left transition-all ${isSelected
                          ? "move-option-active border-2 border-indigo-700 bg-indigo-100 ring-2 ring-indigo-600/25 shadow-sm"
                          : "border-border bg-surface hover:bg-surface-muted"
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[13px] font-black text-foreground">
                            {isSelected && (
                              <CheckCircle2 className="w-4 h-4 shrink-0 text-indigo-600" />
                            )}
                            {t.tableNumber}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-1.5 py-1 rounded ${tblSessions.length > 0
                              ? "bg-primary-soft text-primary"
                              : "bg-emerald-100 text-emerald-800"
                              }`}
                          >
                            {tblSessions.length > 0
                              ? `${tblSessions.length} Open`
                              : "Empty"}
                          </span>
                        </div>
                        <p className="text-[12px] font-semibold text-muted-foreground mt-0.5">
                          {freeSeats.length} of {t.seats} seats free
                        </p>
                      </button>
                    );
                  })}
                </div>

                {moveTargetTableId && (() => {
                  const tbl = floorSnapshot.tables.find(
                    (t) => String(t.id) === moveTargetTableId,
                  );
                  const tblSessions = floorSnapshot.sessions.filter(
                    (s) =>
                      (String(s.tableId) === moveTargetTableId ||
                        (s.linkedTableIds || []).includes(moveTargetTableId)) &&
                      String(s.id) !== String(sessionId),
                  );
                  const freeSeats = Array.isArray(tbl?.freeSeats)
                    ? tbl.freeSeats
                    : [];
                  const chosenSess = tblSessions.find(
                    (s) => String(s.id) === moveTargetSessionId,
                  );
                  const seatOptions = chosenSess
                    ? Array.isArray(chosenSess.occupiedSeats) &&
                      chosenSess.occupiedSeats.length > 0
                      ? [null, ...chosenSess.occupiedSeats]
                      : [
                        null,
                        ...Array.from(
                          { length: Math.max(1, chosenSess.guestCount || 1) },
                          (_, i) => i + 1,
                        ),
                      ]
                    : freeSeats.length > 0
                      ? freeSeats
                      : Array.from(
                        { length: Math.max(1, tbl?.seats || 1) },
                        (_, i) => i + 1,
                      );

                  return (
                    <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-3">
                      {tblSessions.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-[13px] font-bold text-muted-foreground">
                            Target Order / Party:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {tblSessions.map((s, idx) => (
                              <button
                                key={String(s.id)}
                                type="button"
                                onClick={() => {
                                  setMoveTargetSessionId(String(s.id));
                                  setMoveTargetSeat(s.occupiedSeats?.[0] ?? null);
                                }}
                                className={`px-4 py-2 rounded-lg text-[12px] font-bold border ${moveTargetSessionId === String(s.id)
                                  ? "move-option-active bg-primary text-white border-primary"
                                  : "bg-surface text-foreground border-border"
                                  }`}
                              >
                                Party {idx + 1}
                                {s.orderNumber ? ` (#${s.orderNumber})` : ""}
                              </button>
                            ))}
                            {freeSeats.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoveTargetSessionId("");
                                  setMoveTargetSeat(freeSeats[0]);
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${!moveTargetSessionId
                                  ? "move-option-active bg-primary text-white border-primary"
                                  : "bg-surface text-black border-2 border-gray-500"
                                  }`}
                              >
                                New Order (Free Seat)
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {!moveTargetSessionId ? (
                        <p className="text-[12px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                          All items will keep their current seat assignments and
                          the old table will be released automatically.
                        </p>
                      ) : (
                        <div className="space-y-1">
                          <p className="text-[12px] font-bold text-muted-foreground">
                            Seat Preservation:
                          </p>
                          <p className="text-[12px] font-semibold text-muted-foreground">
                            Each item will be moved keeping its own seat number
                            into the selected order.
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsMoveOrderOpen(false)}
                className="flex-1 h-12 text-base font-bold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={isMovingOrder || !moveTargetTableId}
                onClick={handleConfirmMoveOrder}
                className="flex-1 h-12 text-base bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
              >
                {isMovingOrder ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  "Move Order"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Table Order (Staff to Staff) Modal */}
      {isTransferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                {transferView === "CONFIRM" && (
                  <button
                    type="button"
                    disabled={isTransferringTable}
                    onClick={() => {
                      setPendingTransferEmployee(null);
                      setTransferView("SELECT");
                    }}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-foreground hover:bg-surface-muted"
                    aria-label="Back to employee list"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                )}
                <div>
                  <h3 className="text-lg font-black text-foreground">
                    {transferView === "CONFIRM"
                      ? "Confirm Transfer"
                      : "Transfer Table"}
                  </h3>
                  <p className="text-xs font-semibold text-muted-foreground mt-0.5">
                    {getDisplayTableNo() || "Table"}
                    {assignedEmployeeName
                      ? ` · Currently with ${assignedEmployeeName}`
                      : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isTransferringTable}
                onClick={() => {
                  setIsTransferModalOpen(false);
                  setPendingTransferEmployee(null);
                  setTransferView("SELECT");
                }}
                className="p-2 border rounded text-white bg-destructive hover:text-foreground"
                aria-label="Close transfer dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {transferView === "CONFIRM" && pendingTransferEmployee ? (
              <div className="flex flex-col gap-3 py-1">
                <p className="text-xs sm:text-sm font-semibold text-muted-foreground text-center">
                  Transfer{" "}
                  <span className="font-bold text-foreground">
                    {getDisplayTableNo() || "this table"}
                  </span>{" "}
                  to{" "}
                  <span className="font-bold text-foreground">
                    {pendingTransferEmployee.name}
                  </span>
                  ?
                </p>
                <div className="rounded-xl border border-border bg-surface-muted px-3 py-2.5 space-y-1.5">
                  <p className="text-xs sm:text-sm font-semibold text-foreground">
                    They can continue the order and collect payment.
                  </p>
                  {activeOrder?._id ? (
                    <p className="text-xs sm:text-sm font-bold text-foreground">
                      Order credit and tips will transfer to{" "}
                      {pendingTransferEmployee.name}.
                    </p>
                  ) : (
                    <p className="text-xs sm:text-sm font-bold text-foreground">
                      Credit and tips will go to {pendingTransferEmployee.name}.
                    </p>
                  )}
                </div>
                <div className="flex gap-2.5 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isTransferringTable}
                    onClick={() => {
                      setPendingTransferEmployee(null);
                      setTransferView("SELECT");
                    }}
                    className="flex-1 h-10 font-bold border-outline-border text-outline-foreground"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={isTransferringTable}
                    onClick={handleConfirmTransferTable}
                    className="flex-1 h-10 font-bold bg-primary hover:bg-primary-hover text-primary-foreground"
                  >
                    {isTransferringTable ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Transfer table"
                    )}
                  </Button>
                </div>
              </div>
            ) : isLoadingTransferCandidates ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <div className="flex flex-col gap-2 py-1 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                {transferCandidates.length === 0 ? (
                  <p className="text-center text-xs font-semibold text-muted-foreground py-6">
                    No other online employees available.
                  </p>
                ) : (
                  transferCandidates.map((emp) => (
                    <Button
                      key={emp.id || emp._id}
                      type="button"
                      variant="outline"
                      className="h-11 justify-start px-3 font-bold text-foreground"
                      onClick={() => {
                        setPendingTransferEmployee({
                          ...emp,
                          id: emp.id || emp._id,
                        });
                        setTransferView("CONFIRM");
                      }}
                      disabled={isTransferringTable}
                    >
                      <div className="w-7 h-7 rounded-full bg-surface-muted flex items-center justify-center mr-2.5 border border-border">
                        <span
                          className="w-3.5 h-3.5 rounded-full"
                          style={{ backgroundColor: emp.color || "#ccc" }}
                        />
                      </div>
                      <div className="flex flex-col items-start leading-tight">
                        <span className="text-sm">{emp.name}</span>
                        <span className="text-[10px] font-semibold text-muted-foreground uppercase">
                          {emp.role}
                        </span>
                      </div>
                    </Button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Print Preview Modal — bill / KOT / bar (same as Today Orders) */}
      <PrintPreviewModal
        isOpen={isPrintModalOpen}
        onClose={() => {
          setIsPrintModalOpen(false);
          setIsPrePaymentPrint(false);
          setPrintBillSlips(null);
          if (printType === "customer" && pendingReleaseAfterPrint) {
            setPendingReleaseAfterPrint(false);
            setPendingLeaveAfterPrint(false);
            goToFloor();
            return;
          }
          if (printType === "customer" && pendingLeaveAfterPrint) {
            setPendingLeaveAfterPrint(false);
            setPendingReleaseAfterPrint(false);
            leaveAfterDirectPay();
            return;
          }
          setPendingReleaseAfterPrint(false);
          setPendingLeaveAfterPrint(false);
          if (redirectAfterPrint) {
            goToFloor();
          }
        }}
        printType={printType}
        isPrePaymentBill={isPrePaymentPrint}
        hidePaymentSection={isPrePaymentPrint}
        slips={printType === "customer" ? printBillSlips : null}
        order={printOrderData || activeOrder}
        kotItems={printKotItems}
        taxBreakdown={printTaxBreakdown}
        restaurantDetails={restaurantDetails}
        serverName={serverName}
        guestCount={
          printOrderData?.guestCount ??
          activeOrder?.guestCount ??
          sessionData?.guestCount
        }
      />
    </div>
  );
}
