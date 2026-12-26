import { withAuth } from "@/utils/auth";
import Restaurant from "@/models/Restaurant";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";

const ALLOWED_UPDATE_ROLES = [
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
];

// GET - Fetch restaurant-wide POS UI settings (accessible to all authenticated staff)
export const GET = withAuth(async (request) => {
  try {
    const restaurant = await Restaurant.findById(request.restaurant)
      .select("posSettings")
      .lean();

    if (!restaurant) {
      return sendError(new Error("Not Found"), "Restaurant not found", 404);
    }

    const posSettings = {
      hideOptionQty: Boolean(restaurant.posSettings?.hideOptionQty),
    };

    return sendSuccess(posSettings, "POS settings retrieved successfully");
  } catch (error) {
    logger.error("Failed to fetch POS settings", error);
    return sendError(error, "Failed to retrieve POS settings", 500);
  }
});

// PUT - Update restaurant-wide POS UI settings (Manager / Master Terminal / Admin only)
export const PUT = withAuth(async (request) => {
  try {
    const data = await request.json();
    const updateFields = {};

    if (typeof data.hideOptionQty === "boolean") {
      updateFields["posSettings.hideOptionQty"] = data.hideOptionQty;
    }

    if (Object.keys(updateFields).length === 0) {
      return sendError(new Error("Bad Request"), "No valid settings provided", 400);
    }

    const updated = await Restaurant.findByIdAndUpdate(
      request.restaurant,
      { $set: updateFields },
      { new: true }
    )
      .select("posSettings")
      .lean();

    if (!updated) {
      return sendError(new Error("Not Found"), "Restaurant not found", 404);
    }

    const posSettings = {
      hideOptionQty: Boolean(updated.posSettings?.hideOptionQty),
    };

    logger.info(
      `POS settings updated for restaurant ${request.restaurant}: hideOptionQty=${posSettings.hideOptionQty}`
    );

    return sendSuccess(posSettings, "POS settings updated successfully");
  } catch (error) {
    logger.error("Failed to update POS settings", error);
    return sendError(error, "Failed to update POS settings", 500);
  }
}, ALLOWED_UPDATE_ROLES);
