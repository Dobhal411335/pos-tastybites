import { withAuth } from "@/utils/auth";
import Restaurant from "@/models/Restaurant";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";

const ALLOWED_ROLES = [
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
];

// GET - Fetch restaurant online ordering toggle & optional custom message
export const GET = withAuth(async (request) => {
  try {
    const restaurant = await Restaurant.findById(request.restaurant)
      .select("onlineOrderingEnabled onlineOrderingMessage name")
      .lean();

    if (!restaurant) {
      return sendError(new Error("Not Found"), "Restaurant not found", 404);
    }

    return sendSuccess(
      {
        onlineOrderingEnabled: restaurant.onlineOrderingEnabled !== false,
        onlineOrderingMessage: String(restaurant.onlineOrderingMessage || ""),
        restaurantName: restaurant.name || "",
      },
      "Online ordering settings retrieved"
    );
  } catch (error) {
    logger.error("Failed to fetch online ordering settings", error);
    return sendError(error, "Failed to retrieve online ordering settings", 500);
  }
}, ALLOWED_ROLES);

// PUT - Enable or disable online ordering for the restaurant
export const PUT = withAuth(async (request) => {
  try {
    const data = await request.json();
    const updateFields = {};

    if (typeof data.onlineOrderingEnabled === "boolean") {
      updateFields.onlineOrderingEnabled = data.onlineOrderingEnabled;
    }

    if (typeof data.onlineOrderingMessage === "string") {
      updateFields.onlineOrderingMessage = data.onlineOrderingMessage.trim().slice(0, 500);
    }

    if (Object.keys(updateFields).length === 0) {
      return sendError(new Error("Bad Request"), "No valid settings provided", 400);
    }

    const updated = await Restaurant.findByIdAndUpdate(
      request.restaurant,
      { $set: updateFields },
      { new: true }
    )
      .select("onlineOrderingEnabled onlineOrderingMessage name")
      .lean();

    if (!updated) {
      return sendError(new Error("Not Found"), "Restaurant not found", 404);
    }

    logger.info(
      `Online ordering updated for restaurant ${request.restaurant}: enabled=${updated.onlineOrderingEnabled !== false}`
    );

    return sendSuccess(
      {
        onlineOrderingEnabled: updated.onlineOrderingEnabled !== false,
        onlineOrderingMessage: String(updated.onlineOrderingMessage || ""),
        restaurantName: updated.name || "",
      },
      updated.onlineOrderingEnabled !== false
        ? "Online ordering enabled"
        : "Online ordering disabled"
    );
  } catch (error) {
    logger.error("Failed to update online ordering settings", error);
    return sendError(error, "Failed to update online ordering settings", 500);
  }
}, ALLOWED_ROLES);
