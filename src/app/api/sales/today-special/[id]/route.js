import mongoose from "mongoose";
import { withAuth } from "@/utils/auth";
import connectDB from "@/lib/db";
import TodaySpecial, { TODAY_SPECIAL_DAYS } from "@/models/menu/TodaySpecial";
import Tax from "@/models/tax/Tax";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { isDayDiscountManagerRole } from "@/lib/orders/dayDiscount";
import { normalizeIngredients, stripAddonClientFields } from "@/lib/menu/addons";
import {
  normalizeChoiceOptions,
  normalizeDressingOptions,
} from "@/utils/productChoices";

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

export const GET = withAuth(async (request, { params }) => {
  try {
    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can manage Today Specials",
        403,
      );
    }

    await connectDB();
    const { id } = await params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return sendError(new Error("Invalid ID"), "Valid special ID is required", 400);
    }

    const special = await TodaySpecial.findOne({
      _id: id,
      restaurant: request.restaurant,
    })
      .populate("taxes")
      .lean();

    if (!special) {
      return sendError(new Error("Not Found"), "Today special not found", 404);
    }

    return sendSuccess(special, "Today special retrieved successfully");
  } catch (error) {
    logger.error("Failed to get today special", error);
    return sendError(error, "Failed to retrieve today special", 500);
  }
});

export const PUT = withAuth(async (request, { params }) => {
  try {
    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can manage Today Specials",
        403,
      );
    }

    await connectDB();
    const { id } = await params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return sendError(new Error("Invalid ID"), "Valid special ID is required", 400);
    }

    const data = await request.json();
    const updateData = {
      updatedBy: request.employeeId || request.user?.id || null,
    };

    if (data.name !== undefined) {
      const trimmed = String(data.name || "").trim();
      if (!trimmed) {
        return sendError(new Error("Validation Error"), "Product name is required", 400);
      }
      updateData.name = trimmed;
    }

    if (data.productType !== undefined) {
      const normalizedType = String(data.productType).toUpperCase();
      if (!["KITCHEN", "BAR"].includes(normalizedType)) {
        return sendError(new Error("Invalid productType"), "Product type must be KITCHEN or BAR", 400);
      }
      updateData.productType = normalizedType;
    }

    if (data.productCode !== undefined) {
      updateData.productCode = String(data.productCode || "").trim();
    }
    if (data.description !== undefined) {
      updateData.description = String(data.description || "").trim();
    }
    if (data.status !== undefined) {
      updateData.status = data.status === "Inactive" ? "Inactive" : "Active";
    }
    if (data.activeDays !== undefined) {
      updateData.activeDays = Array.from(
        new Set(
          (Array.isArray(data.activeDays) ? data.activeDays : []).filter((d) =>
            TODAY_SPECIAL_DAYS.includes(d),
          ),
        ),
      );
    }
    if (data.taxes !== undefined) {
      updateData.taxes = data.taxes;
      const activeTaxes = await Tax.find({
        _id: { $in: data.taxes },
        restaurant: request.restaurant,
      });
      let totalPercentage = 0;
      let totalFixed = 0;
      const taxNames = [];
      activeTaxes.forEach((t) => {
        taxNames.push(t.name);
        if (t.type === "percent" || t.type === "Percent") totalPercentage += t.value;
        else totalFixed += t.value;
      });
      updateData.taxData = { totalPercentage, totalFixed, taxNames };
    }
    if (data.variants !== undefined) {
      updateData.variants = sanitizeVariants(data.variants);
    }
    if (data.addons !== undefined) {
      updateData.addons = stripAddonClientFields(data.addons);
    }
    if (data.preparationStyleLabel !== undefined) {
      updateData.preparationStyleLabel =
        String(data.preparationStyleLabel || "").trim() || "Style of Preparation";
    }
    if (data.preparationStyles !== undefined) {
      updateData.preparationStyles = (
        Array.isArray(data.preparationStyles) ? data.preparationStyles : []
      )
        .map((s) => String(s || "").trim())
        .filter(Boolean);
    }
    if (data.customData !== undefined) {
      updateData.customData = (Array.isArray(data.customData) ? data.customData : [])
        .map((group) => ({
          name: String(group?.name || "").trim(),
          subChoices: (Array.isArray(group?.subChoices) ? group.subChoices : [])
            .map((v) => String(v || "").trim())
            .filter(Boolean),
        }))
        .filter((group) => group.name && group.subChoices.length > 0);
    }
    if (data.choiceOptions !== undefined) {
      updateData.choiceOptions = normalizeChoiceOptions(data.choiceOptions);
    }
    if (data.dressingOptions !== undefined) {
      updateData.dressingOptions = normalizeDressingOptions(data.dressingOptions);
    }
    if (data.maxVariants !== undefined) {
      updateData.maxVariants = Math.max(
        0,
        Math.floor(Number(data.maxVariants) || 0),
      );
    }
    if (data.displayOrder !== undefined) {
      updateData.displayOrder = Math.max(
        0,
        Math.floor(Number(data.displayOrder) || 0),
      );
    }
    if (data.discount !== undefined) {
      updateData.discount = data.discount || null;
    }
    if (data.discountActive !== undefined) {
      updateData.discountActive = Boolean(data.discountActive);
    }
    if (data.image !== undefined) {
      updateData.image = data.image;
    }
    if (data.salesImage !== undefined) {
      updateData.salesImage = data.salesImage;
    }

    const updated = await TodaySpecial.findOneAndUpdate(
      { _id: id, restaurant: request.restaurant },
      { $set: updateData },
      { returnDocument: "after", runValidators: true },
    )
      .populate("taxes")
      .lean();

    if (!updated) {
      return sendError(new Error("Not Found"), "Today special not found", 404);
    }

    logger.info(`TodaySpecial updated: ${id}`);
    return sendSuccess(updated, "Today special updated successfully");
  } catch (error) {
    logger.error("Failed to update today special", error);
    return sendError(error, "Failed to update today special", 500);
  }
});

export const DELETE = withAuth(async (request, { params }) => {
  try {
    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can manage Today Specials",
        403,
      );
    }

    await connectDB();
    const { id } = await params;
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return sendError(new Error("Invalid ID"), "Valid special ID is required", 400);
    }

    const deleted = await TodaySpecial.findOneAndDelete({
      _id: id,
      restaurant: request.restaurant,
    });
    if (!deleted) {
      return sendError(new Error("Not Found"), "Today special not found", 404);
    }

    logger.info(`TodaySpecial deleted: ${id}`);
    return sendSuccess(null, "Today special deleted successfully");
  } catch (error) {
    logger.error("Failed to delete today special", error);
    return sendError(error, "Failed to delete today special", 500);
  }
});
