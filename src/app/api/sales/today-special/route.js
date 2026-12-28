import mongoose from "mongoose";
import { withAuth } from "@/utils/auth";
import connectDB from "@/lib/db";
import TodaySpecial, { TODAY_SPECIAL_DAYS } from "@/models/menu/TodaySpecial";
import Tax from "@/models/tax/Tax";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import {
  getTodayDayContext,
  isDayDiscountManagerRole,
} from "@/lib/orders/dayDiscount";
import { normalizeIngredients, stripAddonClientFields } from "@/lib/menu/addons";
import {
  normalizeChoiceOptions,
  normalizeDressingOptions,
} from "@/utils/productChoices";

const ALLOWED_READ_ROLES = [
  "ADMIN",
  "MANAGER",
  "SERVER",
  "BARTENDER",
  "STAFF",
  "EMPLOYEE",
  "MANAGER TERMINAL",
  "MASTER TERMINAL",
  "SUPER ADMIN",
];

function sanitizeVariants(variants = []) {
  return (Array.isArray(variants) ? variants : [])
    .filter((v) => v && String(v.size || "").trim())
    .map((v) => ({
      ...v,
      size: String(v.size).trim(),
      price: Number(v.price) || 0,
      status: v.status !== false,
      ingredients: normalizeIngredients(v.ingredients),
      choiceOptions: normalizeChoiceOptions(v.choiceOptions),
      dressingOptions: normalizeDressingOptions(v.dressingOptions),
    }));
}

function sanitizeCustomData(customData = []) {
  return (Array.isArray(customData) ? customData : [])
    .map((group) => ({
      name: String(group?.name || "").trim(),
      subChoices: (Array.isArray(group?.subChoices) ? group.subChoices : [])
        .map((v) => String(v || "").trim())
        .filter(Boolean),
    }))
    .filter((group) => group.name && group.subChoices.length > 0);
}

function sanitizeDays(days = []) {
  return Array.from(
    new Set(
      (Array.isArray(days) ? days : []).filter((d) =>
        TODAY_SPECIAL_DAYS.includes(d),
      ),
    ),
  );
}

async function computeRestaurantTaxData(restaurantId, requestedTaxIds = null) {
  const query = requestedTaxIds
    ? { _id: { $in: requestedTaxIds }, restaurant: restaurantId }
    : { restaurant: restaurantId, status: "Active" };
  const taxes = await Tax.find(query).lean();
  const taxIds = taxes.map((t) => t._id);
  let totalPercentage = 0;
  let totalFixed = 0;
  const taxNames = [];
  for (const t of taxes) {
    taxNames.push(t.name);
    if (t.type === "percent" || t.type === "Percent") {
      totalPercentage += Number(t.value) || 0;
    } else {
      totalFixed += Number(t.value) || 0;
    }
  }
  return {
    taxIds,
    taxData: { totalPercentage, totalFixed, taxNames },
  };
}

export const GET = withAuth(async (request) => {
  try {
    await connectDB();
    const restaurantId = request.restaurant;
    const { searchParams } = new URL(request.url);
    const activeToday =
      searchParams.get("activeToday") === "1" ||
      searchParams.get("activeToday") === "true";

    const context = getTodayDayContext();

    if (activeToday) {
      const specials = await TodaySpecial.find({
        restaurant: restaurantId,
        status: "Active",
        activeDays: context.weekday,
      })
        .populate("taxes")
        .sort({ createdAt: -1 })
        .lean();

      return sendSuccess(
        { specials, context },
        "Today's active specials retrieved successfully",
      );
    }

    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can manage Today Specials",
        403,
      );
    }

    const specials = await TodaySpecial.find({ restaurant: restaurantId })
      .populate("taxes")
      .sort({ createdAt: -1 })
      .lean();

    return sendSuccess(
      { specials, context },
      "Today specials retrieved successfully",
    );
  } catch (error) {
    logger.error("Failed to list today specials", error);
    return sendError(error, "Failed to retrieve today specials", 500);
  }
}, ALLOWED_READ_ROLES);

export const POST = withAuth(async (request) => {
  try {
    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can manage Today Specials",
        403,
      );
    }

    await connectDB();
    const restaurantId = request.restaurant;
    const data = await request.json();

    const name = String(data?.name || "").trim();
    if (!name) {
      return sendError(
        new Error("Validation Error"),
        "Product name is required",
        400,
      );
    }

    const productType = String(data?.productType || "KITCHEN").toUpperCase();
    if (!["KITCHEN", "BAR"].includes(productType)) {
      return sendError(
        new Error("Invalid productType"),
        "Product type must be KITCHEN or BAR",
        400,
      );
    }

    const { taxIds, taxData } = await computeRestaurantTaxData(
      restaurantId,
      Array.isArray(data?.taxes) ? data.taxes : null,
    );

    const activeDays = sanitizeDays(data?.activeDays);
    const status = data?.status === "Inactive" ? "Inactive" : "Active";

    const created = await TodaySpecial.create({
      restaurant: restaurantId,
      name,
      productCode: String(data?.productCode || "").trim(),
      productType,
      description: String(data?.description || "").trim(),
      taxes: taxIds,
      taxData,
      status,
      activeDays,
      maxVariants: Math.max(0, Math.floor(Number(data?.maxVariants) || 0)),
      displayOrder: Math.max(0, Math.floor(Number(data?.displayOrder) || 0)),
      discount: data?.discount || undefined,
      discountActive: data?.discountActive !== false,
      image: data?.image || undefined,
      salesImage: data?.salesImage || undefined,
      variants: sanitizeVariants(data?.variants),
      addons: stripAddonClientFields(data?.addons || []),
      customData: sanitizeCustomData(data?.customData),
      choiceOptions: normalizeChoiceOptions(data?.choiceOptions || []),
      dressingOptions: normalizeDressingOptions(data?.dressingOptions || []),
      preparationStyleLabel:
        String(data?.preparationStyleLabel || "").trim() || "Style of Preparation",
      preparationStyles: (Array.isArray(data?.preparationStyles)
        ? data.preparationStyles
        : []
      )
        .map((s) => String(s || "").trim())
        .filter(Boolean),
      createdBy: request.employeeId || request.user?.id || null,
      updatedBy: request.employeeId || request.user?.id || null,
    });

    const populated = await TodaySpecial.findById(created._id)
      .populate("taxes")
      .lean();

    logger.info(`TodaySpecial created: ${created._id} (${name})`);
    return sendSuccess(populated, "Today special created successfully", 201);
  } catch (error) {
    logger.error("Failed to create today special", error);
    return sendError(error, "Failed to create today special", 500);
  }
});

export const PATCH = withAuth(async (request) => {
  try {
    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can manage Today Specials",
        403,
      );
    }

    await connectDB();
    const restaurantId = request.restaurant;
    const body = await request.json();
    const context = getTodayDayContext();
    const employeeId = request.employeeId || request.user?.id || null;

    if (body?.action === "toggleWholeToday") {
      const nextStatus = body?.active ? "Active" : "Inactive";
      await TodaySpecial.updateMany(
        {
          restaurant: restaurantId,
          activeDays: context.weekday,
        },
        {
          $set: { status: nextStatus, updatedBy: employeeId },
        },
      );
      const specials = await TodaySpecial.find({ restaurant: restaurantId })
        .populate("taxes")
        .sort({ createdAt: -1 })
        .lean();
      return sendSuccess(
        { specials, context },
        `All specials for ${context.weekday} marked ${nextStatus}`,
      );
    }

    if (body?.action === "toggleSingle") {
      const id = String(body?.id || "");
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return sendError(new Error("Invalid ID"), "Invalid special ID", 400);
      }
      const nextStatus = body?.status === "Inactive" ? "Inactive" : "Active";
      const updated = await TodaySpecial.findOneAndUpdate(
        { _id: id, restaurant: restaurantId },
        { $set: { status: nextStatus, updatedBy: employeeId } },
        { returnDocument: "after" },
      )
        .populate("taxes")
        .lean();
      if (!updated) {
        return sendError(new Error("Not Found"), "Today special not found", 404);
      }
      return sendSuccess(updated, `Special marked ${nextStatus}`);
    }

    // Default / saveSchedule: assign selected specialIds to chosen days (Sunday..Saturday)
    const specialIds = (Array.isArray(body?.specialIds) ? body.specialIds : [])
      .map((id) => String(id))
      .filter((id) => mongoose.Types.ObjectId.isValid(id));
    const days = sanitizeDays(body?.days);

    // Remove today's weekday from specials NOT selected for today
    await TodaySpecial.updateMany(
      {
        restaurant: restaurantId,
        _id: { $nin: specialIds },
      },
      {
        $pull: { activeDays: context.weekday },
        $set: { updatedBy: employeeId },
      },
    );

    if (specialIds.length > 0) {
      if (days.length > 0) {
        await TodaySpecial.updateMany(
          {
            restaurant: restaurantId,
            _id: { $in: specialIds },
          },
          {
            $addToSet: { activeDays: { $each: days } },
            $set: { updatedBy: employeeId },
          },
        );
      } else {
        // If user explicitly unchecked all days including today, pull today's weekday
        await TodaySpecial.updateMany(
          {
            restaurant: restaurantId,
            _id: { $in: specialIds },
          },
          {
            $pull: { activeDays: context.weekday },
            $set: { updatedBy: employeeId },
          },
        );
      }
    }

    const specials = await TodaySpecial.find({ restaurant: restaurantId })
      .populate("taxes")
      .sort({ createdAt: -1 })
      .lean();

    return sendSuccess(
      { specials, context },
      "Today special schedule saved successfully",
    );
  } catch (error) {
    logger.error("Failed to update today special schedule", error);
    return sendError(error, "Failed to update today special schedule", 500);
  }
});
