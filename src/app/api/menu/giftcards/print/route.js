import mongoose from "mongoose";
import { withAuth } from "@/utils/auth";
import Giftcard from "@/models/menu/Giftcard";
import Restaurant from "@/models/Restaurant";
import Employee from "@/models/employee/Employee";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { createPrintJob } from "@/lib/printing/printJobService";
import { formatReceiptDateTimeInRestaurantTz } from "@/lib/restaurantTime";

const ALLOWED_ROLES = [
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
];

function formatShortDate(val) {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getStaffDisplayName(emp, fallbackUser) {
  if (emp) {
    return (
      emp.name ||
      [emp.firstName, emp.lastName].filter(Boolean).join(" ").trim() ||
      ""
    );
  }
  return fallbackUser?.name || "";
}

/**
 * GET /api/menu/giftcards/print
 * Returns basic restaurant details for the Gift Card Receipt preview modal.
 */
export const GET = withAuth(async (request) => {
  try {
    const restaurant = await Restaurant.findById(request.restaurant)
      .select("name phone address")
      .lean();

    return sendSuccess(
      {
        restaurantDetails: {
          name: restaurant?.name || "TASTY BITES",
          phone: restaurant?.phone || "",
          address: restaurant?.address || "",
        },
      },
      "Restaurant details retrieved"
    );
  } catch (error) {
    logger.error("Failed to fetch restaurant details for giftcard receipt", error);
    return sendError(error, "Failed to load receipt details", 500);
  }
}, ALLOWED_ROLES);

/**
 * POST /api/menu/giftcards/print
 * Queues a GIFT_CARD_RECEIPT print job to the customer receipt printer (target: RECEIPT).
 * Deliberately excludes the gift card code — confirmation receipt only.
 */
export const POST = withAuth(async (request) => {
  try {
    const body = await request.json().catch(() => ({}));
    const giftcardId = body?.giftcardId || body?.id;

    if (!giftcardId || !mongoose.Types.ObjectId.isValid(giftcardId)) {
      return sendError(new Error("Invalid ID"), "Valid gift card ID is required", 400);
    }

    const requestedById = request.employeeId || request.user?.id || null;

    const [giftcard, restaurant, employee] = await Promise.all([
      Giftcard.findOne({
        _id: giftcardId,
        restaurant: request.restaurant,
      }).lean(),
      Restaurant.findById(request.restaurant)
        .select("name phone address")
        .lean(),
      requestedById && mongoose.Types.ObjectId.isValid(requestedById)
        ? Employee.findById(requestedById).select("name firstName lastName").lean()
        : null,
    ]);

    if (!giftcard) {
      return sendError(new Error("Not Found"), "Gift card not found", 404);
    }

    if (!giftcard.isIssued) {
      return sendError(
        new Error("Validation Error"),
        "Only issued gift cards can have a confirmation receipt printed",
        400
      );
    }

    const issuedBy = getStaffDisplayName(employee, request.user);
    const restaurantDetails = {
      name: restaurant?.name || "TASTY BITES",
      phone: restaurant?.phone || "",
      address: restaurant?.address || "",
    };

    const metadata = {
      giftcardId: String(giftcard._id),
      cardName: giftcard.name || "Gift Card",
      value: Number(giftcard.value || 0),
      recipientName: giftcard.recipientName || "",
      recipientPhone: giftcard.recipientPhone || "",
      recipientEmail: giftcard.recipientEmail || "",
      issueDate: giftcard.issueDate || giftcard.createdAt || new Date(),
      issueDateFormatted: formatShortDate(giftcard.issueDate || giftcard.createdAt),
      validFrom: giftcard.validFrom || null,
      validUntil: giftcard.validUntil || null,
      status: giftcard.status || "Active",
      paymentMethod: giftcard.paymentMethod || null,
      cardType: giftcard.cardType || null,
      issuedBy,
      serverName: issuedBy || null,
      printedAtFormatted: formatReceiptDateTimeInRestaurantTz(new Date()),
      restaurantName: restaurantDetails.name,
      restaurantDetails,
    };

    const idempotencyKey = `giftcard-receipt:${giftcard._id}:${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    const { job } = await createPrintJob({
      restaurantId: request.restaurant,
      orderId: null,
      printType: "GIFT_CARD_RECEIPT",
      printerTarget: "RECEIPT",
      requestedBy: requestedById,
      orderNumber: "GIFT CARD",
      idempotencyKey,
      metadata,
      ticketData: {
        order: null,
        kotItems: [],
        restaurant: restaurantDetails,
        restaurantName: restaurantDetails.name,
        serverName: issuedBy || null,
        guestCount: null,
      },
    });

    logger.info(`Queued GIFT_CARD_RECEIPT print job ${job._id} for giftcard ${giftcard._id}`);

    return sendSuccess(
      {
        printJobId: String(job._id),
        status: job.status,
      },
      "Gift card receipt queued to customer printer",
      201
    );
  } catch (error) {
    logger.error("Failed to queue gift card receipt print job", error);
    return sendError(error, error.message || "Failed to print gift card receipt", 500);
  }
}, ALLOWED_ROLES);
