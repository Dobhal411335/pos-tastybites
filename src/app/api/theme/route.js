import { withAuth } from "@/utils/auth";
import RestaurantTheme from "@/models/RestaurantTheme";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import {
  DEFAULT_COLOR_PALETTE,
  sanitizePalette,
  validatePalettePayload,
} from "@/lib/theme/colorPalette";

const THEME_READ_ROLES = [
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
  "STAFF",
  "EMPLOYEE",
  "SERVER",
  "BARTENDER",
];

const THEME_WRITE_ROLES = [
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MASTER TERMINAL",
  "MANAGER TERMINAL",
];

export const GET = withAuth(async (request) => {
  try {
    const doc = await RestaurantTheme.findOne({
      restaurant: request.restaurant,
    }).lean();

    if (!doc) {
      return sendSuccess(
        {
          presetId: "tasty-bites-classic",
          palette: { ...DEFAULT_COLOR_PALETTE },
        },
        "Default color palette returned"
      );
    }

    return sendSuccess(
      {
        presetId: doc.presetId || "custom",
        palette: sanitizePalette(doc),
        updatedAt: doc.updatedAt || null,
      },
      "Color palette retrieved"
    );
  } catch (error) {
    logger.error("Failed to fetch restaurant theme", error);
    return sendError(error, "Failed to load color palette", 500);
  }
}, THEME_READ_ROLES);

export const PUT = withAuth(async (request) => {
  try {
    const body = await request.json();
    const rawPalette = body?.palette || body;
    const { palette, error } = validatePalettePayload(rawPalette);
    if (error) {
      return sendError(new Error("Validation Error"), error, 400);
    }

    const presetId =
      typeof body?.presetId === "string" && body.presetId.trim()
        ? body.presetId.trim()
        : "custom";

    const updated = await RestaurantTheme.findOneAndUpdate(
      { restaurant: request.restaurant },
      {
        $set: {
          ...palette,
          presetId,
          updatedBy: request.user?.id || null,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();

    const responseData = {
      presetId: updated.presetId,
      palette: sanitizePalette(updated),
      updatedAt: updated.updatedAt,
    };

    if (global.io && request.restaurant) {
      global.io
        .to(`restaurant:${request.restaurant}`)
        .emit("THEME_UPDATED", responseData);
    }

    logger.info(`Restaurant theme updated by ${request.user?.id || "unknown"}`);
    return sendSuccess(responseData, "Color palette saved successfully");
  } catch (error) {
    logger.error("Failed to save restaurant theme", error);
    return sendError(error, "Failed to save color palette", 500);
  }
}, THEME_WRITE_ROLES);
