import { sendEmail } from "@/lib/brevo/sendEmail";
import { onlineOrderStatusTemplate } from "@/lib/brevo/templates/onlineOrderStatusTemplate";
import {
  parsePickupFromSpecialNote,
  stripPickupPrefix,
} from "@/lib/public/pickup";
import { todayRestaurantISO } from "@/lib/restaurantTime";
import Restaurant from "@/models/Restaurant";
import { logger } from "@/utils/logger";
import { getItemLineTotal } from "@/utils/productChoices";

const SUBJECTS = {
  placed: (n, brand, { isUpcomingOffer, offerDateLabel } = {}) =>
    isUpcomingOffer
      ? `Offer booked for ${offerDateLabel || "coming date"} — Order #${n} · ${brand}`
      : `Thank you! Order #${n} received — ${brand}`,
  approved: (n, brand) => `Order #${n} accepted — ${brand} is preparing`,
  ready: (n, brand) => `Order #${n} is ready for pickup — ${brand}`,
  paid: (n, brand) => `Receipt for order #${n} — thanks from ${brand}`,
};

function publicBaseUrl() {
  return String(process.env.NEXT_PUBLIC_BASE_URL || "")
    .trim()
    .replace(/\/$/, "");
}

function formatOfferDateLabel(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return iso || "";
  try {
    return new Date(`${iso}T12:00:00`).toLocaleDateString("en-CA", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return String(iso);
  }
}

function formatRestaurantPhone({ phone, phoneCode, phoneDisplay } = {}) {
  if (phoneDisplay) {
    const code = String(phoneCode || "").trim();
    return code ? `${code} ${phoneDisplay}` : phoneDisplay;
  }
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return digits;
}

function formatPickupLabel(order) {
  const pickup = parsePickupFromSpecialNote(order?.specialNote);
  const offerDate = order?.offerFulfillmentDate || pickup?.date || null;
  const timeRaw = pickup?.time || null;
  let timeLabel = "";
  if (timeRaw) {
    const [hh, mm] = String(timeRaw || "00:00").split(":").map(Number);
    const period = hh >= 12 ? "PM" : "AM";
    const h12 = hh % 12 || 12;
    timeLabel = `${h12}:${String(mm).padStart(2, "0")} ${period}`;
  }
  if (offerDate && timeLabel) return `${offerDate} · ${timeLabel}`;
  if (offerDate) return `${offerDate} · Pickup`;
  if (pickup && timeLabel) return `${pickup.date} · ${timeLabel}`;
  return "Same-day pickup";
}

function getOfferBookingMeta(order) {
  const fulfillmentDate = order?.offerFulfillmentDate
    ? String(order.offerFulfillmentDate)
    : null;
  const hasOfferItems = (order?.items || []).some(
    (item) =>
      Boolean(item?.isOffer) ||
      /^offers?$/i.test(String(item?.category || "")),
  );
  if (!hasOfferItems || !fulfillmentDate) {
    return {
      isOfferBooking: false,
      isUpcomingOffer: false,
      offerFulfillmentDate: null,
      offerDateLabel: null,
    };
  }
  const today = todayRestaurantISO();
  const isUpcomingOffer = fulfillmentDate > today;
  return {
    isOfferBooking: true,
    isUpcomingOffer,
    offerFulfillmentDate: fulfillmentDate,
    offerDateLabel: formatOfferDateLabel(fulfillmentDate),
  };
}

function cleanStringList(list = []) {
  return (Array.isArray(list) ? list : [])
    .map((v) => String(v || "").trim())
    .filter(Boolean);
}

function mapSelectionSubChoice(entry) {
  if (entry == null) return null;
  if (typeof entry === "string" || typeof entry === "number") {
    const name = String(entry).trim();
    return name ? { name, price: 0, qty: 1 } : null;
  }
  if (typeof entry === "object") {
    const name = String(entry.name || entry.label || "").trim();
    if (!name) return null;
    const rawQty = Number(entry.qty);
    const qty = Number.isFinite(rawQty)
      ? Math.max(1, Math.floor(rawQty))
      : 1;
    const price = Math.round((Number(entry.price) || 0) * 100) / 100;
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

function mapSelectionGroups(groups = []) {
  return (Array.isArray(groups) ? groups : [])
    .map((group) => {
      const name = String(group?.name || "").trim();
      const subChoices = (Array.isArray(group?.subChoices)
        ? group.subChoices
        : []
      )
        .map(mapSelectionSubChoice)
        .filter(Boolean);
      if (!name || !subChoices.length) return null;
      return { name, subChoices };
    })
    .filter(Boolean);
}

function mapCustomExtras(extras = []) {
  return (Array.isArray(extras) ? extras : [])
    .map((extra) => {
      const name = String(extra?.name || "").trim();
      if (!name) return null;
      const qty = Number(extra?.qty);
      return {
        name,
        price: Number.isFinite(Number(extra?.price))
          ? Number(extra.price)
          : 0,
        qty: Number.isFinite(qty) && qty > 0 ? Math.floor(qty) : 1,
      };
    })
    .filter(Boolean);
}

/** Hide default placeholder size — only keep a real size the guest chose. */
function mapItemSize(item) {
  const size = String(item?.size || item?.selectedSize || "").trim();
  if (!size) return null;
  if (size.toLowerCase() === "standard") return null;
  return size;
}

/** Drop option strings that already appear as style / selection labels. */
function mapItemOptions(item) {
  const style = String(item?.preparationStyle || "")
    .trim()
    .toLowerCase();
  const known = new Set();
  if (style) known.add(style);

  for (const group of [
    ...(item?.choiceSelections || []),
    ...(item?.customDataSelections || []),
    ...(item?.addonChoiceSelections || []),
  ]) {
    for (const sub of group?.subChoices || []) {
      const mapped = mapSelectionSubChoice(sub);
      const v = String(mapped?.name || sub || "")
        .trim()
        .toLowerCase();
      if (v) known.add(v);
    }
  }

  return cleanStringList(item?.options).filter(
    (opt) => !known.has(String(opt).trim().toLowerCase()),
  );
}

/** Full line-item payload for emails (mirrors Order item fields guests care about). */
function mapOrderItems(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => {
    const qty = Number(item?.qty) || 1;
    const price = item?.price != null ? Number(item.price) : null;
    return {
      name: item?.name || "Item",
      qty,
      price,
      tax: item?.tax != null ? Number(item.tax) : 0,
      size: mapItemSize(item),
      preparationStyle: item?.preparationStyle || null,
      isOffer: Boolean(item?.isOffer),
      isTodaySpecial: Boolean(item?.isTodaySpecial),
      originalPrice:
        item?.originalPrice != null ? Number(item.originalPrice) : null,
      dayDiscount: item?.dayDiscount || null,
      options: mapItemOptions(item),
      inclusions: cleanStringList(item?.inclusions),
      choices: cleanStringList(item?.choices),
      drinks: cleanStringList(item?.drinks),
      choiceSelections: mapSelectionGroups(item?.choiceSelections),
      customDataSelections: mapSelectionGroups(item?.customDataSelections),
      addonChoiceSelections: mapSelectionGroups(item?.addonChoiceSelections),
      dressingSelections: (Array.isArray(item?.dressingSelections)
        ? item.dressingSelections
        : []
      )
        .map((group) => {
          const name = String(group?.name || "").trim();
          const options = (Array.isArray(group?.options) ? group.options : [])
            .map((opt) => {
              const optName = String(opt?.name || "").trim();
              if (!optName) return null;
              return {
                name: optName,
                price: Number(opt?.price) > 0 ? Number(opt.price) : 0,
                subOptions: cleanStringList(opt?.subOptions),
              };
            })
            .filter(Boolean);
          if (!name || !options.length) return null;
          return { name, options };
        })
        .filter(Boolean),
      customExtras: mapCustomExtras(item?.customExtras),
      notes: String(item?.notes || "").trim() || null,
      lineTotal:
        item?.lineTotal != null
          ? Number(item.lineTotal)
          : getItemLineTotal(item),
    };
  });
}

/**
 * Send a status email for an online pickup order.
 * Never throws to callers — logs and returns { sent: false } on failure.
 *
 * @param {"placed"|"approved"|"ready"|"paid"} type
 */
export async function sendOnlineOrderStatusEmail({
  type,
  order,
  restaurantName,
  address,
  phone: restaurantPhoneRaw,
  phoneCode: restaurantPhoneCode,
  phoneDisplay: restaurantPhoneDisplay,
}) {
  try {
    if (!process.env.BREVO_API_KEY) {
      if (process.env.NODE_ENV !== "production") {
        logger?.warn?.(
          `[dev] Skipping online order ${type} email (no BREVO_API_KEY) for #${order?.orderNumber}`
        );
      }
      return { sent: false, reason: "no_brevo" };
    }

    const to = String(order?.guestEmail || "").trim().toLowerCase();
    if (!to || !to.includes("@")) {
      return { sent: false, reason: "no_email" };
    }

    const brand =
      restaurantName ||
      process.env.BREVO_SENDER_NAME ||
      "Tasty Bites";
    const ticket = String(order?.orderNumber || "").trim();
    const base = publicBaseUrl();
    const trackUrl = base ? `${base}/order/${encodeURIComponent(ticket)}` : null;
    const orderAgainUrl = base ? `${base}/menu` : null;
    const customerNote = stripPickupPrefix(order?.specialNote || "");
    const offerMeta = getOfferBookingMeta(order);

    const guestPhoneDigits = String(order.contactNumber || "").replace(
      /\D/g,
      "",
    );
    const guestPhoneDisplay =
      guestPhoneDigits.length === 10
        ? `(${guestPhoneDigits.slice(0, 3)}) ${guestPhoneDigits.slice(3, 6)}-${guestPhoneDigits.slice(6)}`
        : guestPhoneDigits || null;

    const restaurantPhone = formatRestaurantPhone({
      phone: restaurantPhoneRaw,
      phoneCode: restaurantPhoneCode,
      phoneDisplay: restaurantPhoneDisplay,
    });

    const htmlContent = onlineOrderStatusTemplate({
      type,
      guestName: order.partyName || order.guestName,
      restaurantName: brand,
      orderNumber: ticket,
      invoiceNumber: order.invoiceNumber || null,
      pickupLabel: formatPickupLabel(order),
      totalAmount: order.totalAmount,
      trackUrl,
      orderAgainUrl,
      address: address || null,
      restaurantPhone,
      status:
        order.status ||
        (type === "placed" ? "PENDING" : type === "paid" ? "PAID" : null),
      paymentStatus:
        order.paymentStatus || (type === "paid" ? "PAID" : "UNPAID"),
      items: mapOrderItems(order.items),
      subTotal: order.subTotal,
      taxTotal: order.taxTotal,
      discountTotal: order.discountTotal,
      discountCode: order.discountCode || null,
      serviceChargeTotal: order.serviceChargeTotal,
      serviceChargeName: order.serviceChargeName || null,
      customerNote: customerNote || null,
      guestPhone: guestPhoneDisplay,
      guestEmail: to,
      paymentMethod: order.paymentMethod || null,
      tipAmount: order.tipAmount,
      tipMethod: order.tipMethod || null,
      cashAmount: order.cashAmount,
      cardAmount: order.cardAmount,
      giftcardUsedAmount: order.giftcardUsedAmount,
      giftcardCode: order.giftcardCode || null,
      isOfferBooking: offerMeta.isOfferBooking,
      isUpcomingOffer: offerMeta.isUpcomingOffer,
      offerFulfillmentDate: offerMeta.offerFulfillmentDate,
      offerDateLabel: offerMeta.offerDateLabel,
    });

    const subjectFn = SUBJECTS[type] || SUBJECTS.placed;
    await sendEmail({
      to,
      subject: subjectFn(ticket, brand, offerMeta),
      htmlContent,
    });

    return { sent: true };
  } catch (err) {
    logger?.error?.(`Failed to send online order ${type} email`, err);
    console.error(`Failed to send online order ${type} email`, err);
    return { sent: false, reason: "send_failed", error: err };
  }
}

/**
 * After POS payment completes: send receipt email for ONLINE orders only.
 * Safe to call from any payment path — no-ops for dine-in / non-paid.
 */
export async function maybeSendOnlineOrderPaidEmail(order) {
  try {
    if (!order) return { sent: false, reason: "no_order" };
    if (String(order.source || "").toUpperCase() !== "ONLINE") {
      return { sent: false, reason: "not_online" };
    }
    if (String(order.paymentStatus || "").toUpperCase() !== "PAID") {
      return { sent: false, reason: "not_paid" };
    }

    const restaurant = await Restaurant.findById(order.restaurantId)
      .select("name address slug")
      .lean();
    let profile = null;
    try {
      if (restaurant?.slug) {
        const { getPublicRestaurantProfile } = await import(
          "@/lib/public/resolveRestaurant"
        );
        profile = await getPublicRestaurantProfile(restaurant.slug);
      }
    } catch {
      profile = null;
    }

    return await sendOnlineOrderStatusEmail({
      type: "paid",
      order,
      restaurantName: profile?.name || restaurant?.name,
      address: profile?.address || restaurant?.address || null,
      phone: profile?.phone || null,
      phoneCode: profile?.phoneCode || null,
      phoneDisplay: profile?.phoneDisplay || null,
    });
  } catch (err) {
    logger?.error?.("Failed to send online order paid email", err);
    console.error("Failed to send online order paid email", err);
    return { sent: false, reason: "send_failed", error: err };
  }
}
