import mongoose from "mongoose";
import { withAuth } from "@/utils/auth";
import Order from "@/models/Order";
import Employee from "@/models/employee/Employee";
import Restaurant from "@/models/Restaurant";
import Product from "@/models/menu/Product";
import TodaySpecial from "@/models/menu/TodaySpecial";
import Tax from "@/models/tax/Tax";
import OperationalAuditLog from "@/models/OperationalAuditLog";
import { resolveOperationalActor } from "@/lib/orders/resolveOperationalActor";
import { buildTaxBreakdownForOrder } from "@/lib/eod/buildTaxBreakdown";
import { getSocketServer } from "@/lib/socketServer";
import {
  getItemLineTotal,
  customExtrasUnitTotal,
  choiceSelectionsUnitTotal,
  addonChoiceSelectionsLineTotal,
} from "@/utils/productChoices";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function formatPersonName(person) {
  if (!person) return null;
  return (
    person.name ||
    [person.firstName, person.lastName].filter(Boolean).join(" ") ||
    null
  );
}

// GET - Fetch a single order by MongoDB id or orderNumber (for receipts / history)
export const GET = withAuth(async (request, { params }) => {
  try {
    const { id } = await params;
    if (!id) {
      return sendError(new Error("Missing ID"), "Order ID is required", 400);
    }

    const restaurantId = request.restaurant;
    const { searchParams } = new URL(request.url);
    const query = { restaurantId };
    const includeDeleted =
      searchParams.get("includeDeleted") === "1" ||
      searchParams.get("includeDeleted") === "true";

    if (mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === String(id)) {
      query._id = id;
    } else {
      query.orderNumber = String(id);
    }

    // Soft-deleted orders only visible to Admin/Manager with includeDeleted
    const role = String(request.role || "").toUpperCase();
    const canViewDeleted =
      includeDeleted &&
      ["ADMIN", "SUPER ADMIN", "MASTER TERMINAL", "MANAGER", "MANAGER TERMINAL"].includes(
        role
      );
    if (!canViewDeleted) {
      query.isActive = { $ne: false };
    }

    const order = await Order.findOne(query).lean();
    if (!order) {
      return sendError(new Error("Not Found"), "Order not found", 404);
    }
    if (order.isActive === false && !canViewDeleted) {
      return sendError(new Error("Not Found"), "Order not found", 404);
    }

    let processedByName = null;
    let waivedByName = null;
    const peopleToLoad = [];
    if (order.processedBy) peopleToLoad.push(order.processedBy);
    if (order.waivedBy) peopleToLoad.push(order.waivedBy);
    if (peopleToLoad.length) {
      const people = await Employee.find({ _id: { $in: peopleToLoad } })
        .select("firstName lastName name")
        .lean();
      const byId = new Map(people.map((emp) => [String(emp._id), formatPersonName(emp)]));
      processedByName = order.processedBy ? byId.get(String(order.processedBy)) || null : null;
      waivedByName = order.waivedBy ? byId.get(String(order.waivedBy)) || null : null;
    }

    const restaurant = await Restaurant.findById(restaurantId)
      .select("name phone address")
      .lean();

    return sendSuccess(
      {
        ...order,
        processedByName,
        waivedByName,
        restaurantDetails: restaurant
          ? {
              name: restaurant.name,
              phone: restaurant.phone,
              address: restaurant.address,
            }
          : null,
      },
      "Order fetched successfully"
    );
  } catch (error) {
    logger.error(`Failed to fetch order ${params?.id}`, error);
    return sendError(error, "Failed to fetch order", 500);
  }
}, ["ADMIN", "MANAGER", "STAFF"]);

const ALLOWED_ORDER_STATUSES = new Set([
  "PENDING",
  "CONFIRMED",
  "COMPLETED",
  "PAID",
  "CANCELLED",
  "WAIVED",
]);
const ALLOWED_PAYMENT_STATUSES = new Set([
  "UNPAID",
  "PARTIAL",
  "PAID",
  "REFUNDED",
]);

function taxFromDocs(taxes, lineBase, qty) {
  if (!Array.isArray(taxes) || taxes.length === 0) return 0;
  let total = 0;
  for (const t of taxes) {
    if (!t || String(t.status || "").toLowerCase() === "inactive") continue;
    const isPercent = String(t.type || "").toLowerCase().includes("percent");
    if (isPercent) {
      total += (lineBase * (Number(t.value) || 0)) / 100;
    } else {
      total += (Number(t.value) || 0) * qty;
    }
  }
  return total;
}

// PATCH - Full order edit for Admin & Terminal Manager
export const PATCH = withAuth(async (request, { params }) => {
  try {
    const { id } = await params;
    if (!id) {
      return sendError(new Error("Missing ID"), "Order ID is required", 400);
    }

    const restaurantId = request.restaurant;
    const query = { restaurantId, isActive: { $ne: false } };
    if (
      mongoose.Types.ObjectId.isValid(id) &&
      String(new mongoose.Types.ObjectId(id)) === String(id)
    ) {
      query._id = id;
    } else {
      query.orderNumber = String(id);
    }

    const order = await Order.findOne(query);
    if (!order) {
      return sendError(new Error("Not Found"), "Order not found", 404);
    }

    const body = await request.json();
    const actor = await resolveOperationalActor(request);
    if (!actor?.actorId) {
      return sendError(
        new Error("Unauthorized"),
        "Unable to resolve actor identity for audit logging",
        401,
      );
    }

    const previousSnapshot = {
      itemCount: order.items?.length || 0,
      subTotal: order.subTotal,
      taxTotal: order.taxTotal,
      discountTotal: order.discountTotal,
      serviceChargeTotal: order.serviceChargeTotal,
      totalAmount: order.totalAmount,
      tipAmount: order.tipAmount,
      tipMethod: order.tipMethod,
      paymentStatus: order.paymentStatus,
      status: order.status,
      paymentMethod: order.paymentMethod,
      cardType: order.cardType,
      cashAmount: order.cashAmount,
      cardAmount: order.cardAmount,
      paymentSplits: order.paymentSplits,
      partyName: order.partyName || order.guestName,
      tableNo: order.tableNo,
    };

    // 1. Metadata & customer fields
    if (body.partyName !== undefined || body.guestName !== undefined) {
      const nextName = String(body.partyName ?? body.guestName ?? "").trim() || null;
      order.partyName = nextName;
      order.guestName = nextName;
    }
    if (body.guestCount !== undefined) {
      const n = Number(body.guestCount);
      order.guestCount =
        body.guestCount === null || body.guestCount === "" || !Number.isFinite(n)
          ? null
          : Math.max(1, Math.round(n));
    }
    if (body.tableNo !== undefined) {
      order.tableNo = String(body.tableNo || "").trim() || null;
    }
    if (body.contactNumber !== undefined) {
      order.contactNumber = String(body.contactNumber || "").trim() || null;
    }
    if (body.guestCountryCode !== undefined) {
      order.guestCountryCode = String(body.guestCountryCode || "").trim() || null;
    }
    if (body.guestEmail !== undefined) {
      order.guestEmail = String(body.guestEmail || "").trim() || null;
    }
    if (body.specialNote !== undefined) {
      order.specialNote = String(body.specialNote || "").trim() || null;
    }
    if (body.staffOrderReason !== undefined) {
      order.staffOrderReason = String(body.staffOrderReason || "").trim() || null;
    }

    if (body.status !== undefined) {
      const upperStatus = String(body.status || "").trim().toUpperCase();
      if (!ALLOWED_ORDER_STATUSES.has(upperStatus)) {
        return sendError(new Error("Invalid Status"), "Invalid order status", 400);
      }
      order.status = upperStatus;
    }

    if (body.paymentStatus !== undefined) {
      const upperPayStatus = String(body.paymentStatus || "").trim().toUpperCase();
      if (!ALLOWED_PAYMENT_STATUSES.has(upperPayStatus)) {
        return sendError(new Error("Invalid Payment Status"), "Invalid payment status", 400);
      }
      order.paymentStatus = upperPayStatus;
    }

    // 2. Items
    if (Array.isArray(body.items)) {
      if (body.items.length === 0) {
        return sendError(new Error("Empty items"), "Order must have at least one item", 400);
      }

      const normalizedItems = [];
      for (const raw of body.items) {
        const name = String(raw?.name || "").trim();
        const qty = Math.max(1, Math.round(Number(raw?.qty) || 1));
        const price = Math.max(0, r2(raw?.price));
        if (!name) {
          return sendError(new Error("Invalid item"), "Every order item must have a name", 400);
        }
        normalizedItems.push({
          menuItemId: raw.menuItemId ? String(raw.menuItemId) : undefined,
          name,
          productCode: String(raw.productCode || ""),
          category: raw.category ? String(raw.category) : undefined,
          size: String(raw.size || "Standard"),
          sizes: Array.isArray(raw.sizes) ? raw.sizes : [],
          qty,
          price,
          originalPrice:
            raw.originalPrice !== undefined && raw.originalPrice !== null
              ? r2(raw.originalPrice)
              : null,
          dayDiscount: raw.dayDiscount || undefined,
          tax: Math.max(0, r2(raw.tax)),
          serviceCharge: Math.max(0, r2(raw.serviceCharge)),
          options: Array.isArray(raw.options) ? raw.options : [],
          preparationStyle: raw.preparationStyle || null,
          productType:
            String(raw.productType || "").toUpperCase() === "BAR" ? "BAR" : "KITCHEN",
          isOffer: Boolean(raw.isOffer),
          isTodaySpecial: Boolean(raw.isTodaySpecial),
          inclusions: Array.isArray(raw.inclusions) ? raw.inclusions : [],
          choices: Array.isArray(raw.choices) ? raw.choices : [],
          choiceSelections: Array.isArray(raw.choiceSelections) ? raw.choiceSelections : [],
          customDataSelections: Array.isArray(raw.customDataSelections)
            ? raw.customDataSelections
            : [],
          addonChoiceSelections: Array.isArray(raw.addonChoiceSelections)
            ? raw.addonChoiceSelections
            : [],
          drinks: Array.isArray(raw.drinks) ? raw.drinks : [],
          notes: String(raw.notes || ""),
          customExtras: Array.isArray(raw.customExtras)
            ? raw.customExtras.map((ex) => ({
                name: String(ex?.name || "").trim(),
                price: Math.max(0, r2(ex?.price)),
                qty: Math.max(1, Math.round(Number(ex?.qty) || 1)),
              }))
            : [],
          sentQty: Number(raw.sentQty) || 0,
          cartId: raw.cartId ? String(raw.cartId) : undefined,
          seatNumber:
            raw.seatNumber !== undefined && raw.seatNumber !== null && raw.seatNumber !== ""
              ? Number(raw.seatNumber)
              : null,
        });
      }
      order.items = normalizedItems;
    }

    // 3. Recompute subTotal, discount, tax, service charge, and totalAmount
    const subTotal = r2(
      (order.items || []).reduce((sum, item) => sum + getItemLineTotal(item), 0),
    );
    order.subTotal = subTotal;

    if (body.discountCode !== undefined) {
      order.discountCode = String(body.discountCode || "").trim() || null;
    }
    if (body.discountPercent !== undefined) {
      const dp = Number(body.discountPercent);
      order.discountPercent =
        body.discountPercent === null || body.discountPercent === "" || !Number.isFinite(dp)
          ? null
          : Math.max(0, Math.min(100, dp));
    }
    if (body.discountTotal !== undefined) {
      order.discountTotal = Math.min(subTotal, Math.max(0, r2(body.discountTotal)));
    } else if (order.discountTotal > subTotal) {
      order.discountTotal = subTotal;
    }

    if (body.serviceChargeTotal !== undefined) {
      order.serviceChargeTotal = Math.max(0, r2(body.serviceChargeTotal));
    }
    if (body.serviceChargeName !== undefined) {
      order.serviceChargeName = String(body.serviceChargeName || "").trim() || null;
    }

    const discountTotal = r2(order.discountTotal || 0);
    const taxableRatio =
      subTotal > 0 ? Math.max(0, subTotal - discountTotal) / subTotal : 1;

    if (
      body.manualTaxTotal !== undefined &&
      body.manualTaxTotal !== null &&
      body.manualTaxTotal !== ""
    ) {
      order.taxTotal = Math.max(0, r2(body.manualTaxTotal));
    } else {
      const productIds = [
        ...new Set(
          (order.items || [])
            .filter(
              (i) =>
                !i.isTodaySpecial &&
                !i.isOffer &&
                i.menuItemId &&
                mongoose.Types.ObjectId.isValid(i.menuItemId),
            )
            .map((i) => String(i.menuItemId)),
        ),
      ];
      const specialIds = [
        ...new Set(
          (order.items || [])
            .filter(
              (i) =>
                i.isTodaySpecial &&
                i.menuItemId &&
                mongoose.Types.ObjectId.isValid(i.menuItemId),
            )
            .map((i) => String(i.menuItemId)),
        ),
      ];

      const [products, specials, globalTaxes] = await Promise.all([
        productIds.length
          ? Product.find({ _id: { $in: productIds } }).populate("taxes").lean()
          : [],
        specialIds.length
          ? TodaySpecial.find({ _id: { $in: specialIds } }).populate("taxes").lean()
          : [],
        Tax.find({ restaurant: restaurantId, status: "Active" }).lean(),
      ]);

      const productMap = new Map(products.map((p) => [String(p._id), p]));
      const specialMap = new Map(specials.map((s) => [String(s._id), s]));

      let computedTaxTotal = 0;
      for (const item of order.items) {
        const qty = Math.max(1, Number(item.qty) || 1);
        const lineBase =
          (((Number(item.price) || 0) +
            customExtrasUnitTotal(item.customExtras) +
            choiceSelectionsUnitTotal(item)) *
            qty +
            addonChoiceSelectionsLineTotal(item)) *
          taxableRatio;

        const linked = item.isTodaySpecial
          ? specialMap.get(String(item.menuItemId))
          : productMap.get(String(item.menuItemId));
        const linkedTaxes = linked?.taxes?.filter(
          (t) => t && String(t.status || "").toLowerCase() !== "inactive",
        );

        let itemTax = 0;
        if (linkedTaxes && linkedTaxes.length > 0) {
          itemTax = taxFromDocs(linkedTaxes, lineBase, qty);
        } else if (globalTaxes.length > 0) {
          itemTax = taxFromDocs(globalTaxes, lineBase, qty);
        } else {
          itemTax = Number(item.tax) || 0;
        }
        item.tax = r2(itemTax);
        computedTaxTotal += item.tax;
      }
      order.taxTotal = r2(computedTaxTotal);
    }

    order.totalAmount = r2(
      Math.max(
        0,
        subTotal -
          discountTotal +
          r2(order.taxTotal || 0) +
          r2(order.serviceChargeTotal || 0),
      ),
    );

    // 4. Payment fields
    if (body.paymentMethod !== undefined) {
      order.paymentMethod = String(body.paymentMethod || "").trim() || null;
    }
    if (body.cardType !== undefined) {
      order.cardType = String(body.cardType || "").trim() || null;
    }
    if (body.cashAmount !== undefined) {
      order.cashAmount =
        body.cashAmount === null || body.cashAmount === ""
          ? null
          : Math.max(0, r2(body.cashAmount));
    }
    if (body.cardAmount !== undefined) {
      order.cardAmount =
        body.cardAmount === null || body.cardAmount === ""
          ? null
          : Math.max(0, r2(body.cardAmount));
    }
    if (body.giftcardCode !== undefined) {
      order.giftcardCode = String(body.giftcardCode || "").trim() || null;
    }
    if (body.giftcardUsedAmount !== undefined) {
      order.giftcardUsedAmount = Math.max(0, r2(body.giftcardUsedAmount));
    }
    if (body.tipAmount !== undefined) {
      order.tipAmount = Math.max(0, r2(body.tipAmount));
    }
    if (body.tipMethod !== undefined) {
      order.tipMethod = String(body.tipMethod || "").trim() || null;
    }
    if (Array.isArray(body.paymentSplits)) {
      order.paymentSplits = body.paymentSplits
        .filter((s) => s && String(s.name || "").trim())
        .map((s) => ({
          name: String(s.name).trim(),
          amount: Math.max(0, r2(s.amount)),
          method: String(s.method || "Card").trim(),
          cardType: s.cardType ? String(s.cardType).trim() : null,
          tipAmount: Math.max(0, r2(s.tipAmount)),
          tipMethod: s.tipMethod ? String(s.tipMethod).trim() : null,
          cashAmount:
            s.cashAmount !== undefined && s.cashAmount !== null && s.cashAmount !== ""
              ? Math.max(0, r2(s.cashAmount))
              : null,
          cardAmount:
            s.cardAmount !== undefined && s.cardAmount !== null && s.cardAmount !== ""
              ? Math.max(0, r2(s.cardAmount))
              : null,
          paidAt: s.paidAt ? new Date(s.paidAt) : new Date(),
          seatNumber:
            s.seatNumber !== undefined && s.seatNumber !== null && s.seatNumber !== ""
              ? Number(s.seatNumber)
              : null,
          seatNumbers: Array.isArray(s.seatNumbers) ? s.seatNumbers : undefined,
        }));
    }

    if (
      (order.paymentStatus === "PAID" || order.status === "PAID") &&
      !order.paidAt
    ) {
      order.paidAt = new Date();
    }

    order.taxBreakdown = await buildTaxBreakdownForOrder(order, restaurantId);
    order.updatedBy = actor.actorId;

    await order.save();

    await OperationalAuditLog.create({
      restaurantId,
      actorId: actor.actorId,
      actorType: actor.actorType,
      actorName: actor.actorName,
      action: "ORDER_UPDATED",
      orderId: order._id,
      tableSessionId: order.tableSession || undefined,
      tableId: order.table || undefined,
      floorId: order.floor || undefined,
      previousValue: previousSnapshot,
      newValue: {
        itemCount: order.items?.length || 0,
        subTotal: order.subTotal,
        taxTotal: order.taxTotal,
        discountTotal: order.discountTotal,
        serviceChargeTotal: order.serviceChargeTotal,
        totalAmount: order.totalAmount,
        tipAmount: order.tipAmount,
        tipMethod: order.tipMethod,
        paymentStatus: order.paymentStatus,
        status: order.status,
        paymentMethod: order.paymentMethod,
        cardType: order.cardType,
        cashAmount: order.cashAmount,
        cardAmount: order.cardAmount,
        paymentSplits: order.paymentSplits,
        partyName: order.partyName || order.guestName,
        tableNo: order.tableNo,
      },
      reason: String(body.editReason || "").trim() || "Order edited by Admin/Manager",
    });

    try {
      const io = getSocketServer();
      io?.to(`restaurant:${restaurantId}`).emit("order:updated", {
        orderId: order._id,
        orderNumber: order.orderNumber,
      });
    } catch (sockErr) {
      logger.warn("Socket emit failed after order edit", sockErr);
    }

    logger.info(`Order ${order.orderNumber} (${order._id}) edited by ${actor.actorName}`);
    return sendSuccess(order, "Order updated successfully");
  } catch (error) {
    logger.error(`Failed to edit order ${params?.id}`, error);
    return sendError(error, "Failed to update order", 500);
  }
}, ["ADMIN", "MANAGER"]);
