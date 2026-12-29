import { withAuth } from "@/utils/auth";
import WaivePassword from "@/models/WaivePassword";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";

const ADMIN_ROLES = ["ADMIN", "MASTER TERMINAL", "MANAGER TERMINAL"];

export const GET = withAuth(async (request) => {
  try {
    const records = await WaivePassword.find({
      restaurantId: request.restaurant,
    })
      .sort({ createdAt: -1 })
      .populate("usageLogs.employeeId", "firstName lastName name role email")
      .populate(
        "usageLogs.orderId",
        "orderNumber invoiceNumber tableNo orderType source guestName partyName status totalAmount subTotal taxTotal discountTotal items waivedAt waiveReason",
      )
      .lean();

    const active = records.find((r) => r.isActive) || null;
    return sendSuccess(
      { active, history: records },
      "Waive passwords retrieved",
    );
  } catch (error) {
    logger.error("Failed to list waive passwords", error);
    return sendError(error, "Failed to retrieve waive passwords", 500);
  }
}, ADMIN_ROLES);

export const POST = withAuth(async (request) => {
  try {
    const body = await request.json();
    const rawPassword = String(body?.password ?? "").trim();

    if (!rawPassword) {
      return sendError(
        new Error("Validation"),
        "Waive off password is required",
        400,
      );
    }

    if (rawPassword.length < 3) {
      return sendError(
        new Error("Validation"),
        "Password must be at least 3 characters",
        400,
      );
    }

    const now = new Date();
    // Deactivate any currently active waive password for this restaurant
    await WaivePassword.updateMany(
      { restaurantId: request.restaurant, isActive: true },
      { $set: { isActive: false, deactivatedAt: now } },
    );

    const createdByName =
      request.user?.name ||
      `${request.user?.firstName || ""} ${request.user?.lastName || ""}`.trim() ||
      request.user?.email ||
      "Admin";

    const created = await WaivePassword.create({
      restaurantId: request.restaurant,
      password: rawPassword,
      isActive: true,
      createdBy: request.user?.id || request.user?._id || null,
      createdByName,
      usageCount: 0,
      usageLogs: [],
    });

    logger.info(
      `Waive password updated for restaurant ${request.restaurant} by ${createdByName}`,
    );

    return sendSuccess(created, "Waive off password updated successfully", 201);
  } catch (error) {
    logger.error("Failed to update waive password", error);
    return sendError(error, "Failed to update waive off password", 500);
  }
}, ADMIN_ROLES);
