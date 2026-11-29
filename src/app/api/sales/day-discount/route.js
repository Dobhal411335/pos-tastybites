import mongoose from "mongoose";
import { withAuth } from "@/utils/auth";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import connectDB from "@/lib/db";
import DayDiscount from "@/models/menu/DayDiscount";
import Product from "@/models/menu/Product";
import Category from "@/models/menu/Category";
import Coupon from "@/models/menu/Coupon";
import {
  DAYS_OF_WEEK,
  getTodayDayContext,
  isDayDiscountActiveForDate,
  isDayDiscountManagerRole,
} from "@/lib/orders/dayDiscount";
import { logger } from "@/utils/logger";

const ALLOWED_READ_ROLES = [
  "ADMIN",
  "MANAGER",
  "STAFF",
  "SERVER",
  "BARTENDER",
  "EMPLOYEE",
];

function cleanId(val) {
  if (!val) return null;
  const s = String(val._id || val).trim();
  return mongoose.Types.ObjectId.isValid(s) ? s : null;
}

export const GET = withAuth(async (request) => {
  try {
    await connectDB();
    const restaurantId = request.restaurant;
    const { searchParams } = new URL(request.url);
    const activeToday = searchParams.get("activeToday") === "true";

    const context = getTodayDayContext();

    const rules = await DayDiscount.find(
      activeToday
        ? { restaurant: restaurantId, isActive: true }
        : { restaurant: restaurantId },
    )
      .populate("category", "name")
      .populate("product", "name productCode category")
      .sort({ dayOfWeek: 1, createdAt: 1 })
      .lean();

    if (activeToday) {
      const todayRules = rules.filter((r) =>
        isDayDiscountActiveForDate(r, context),
      );
      return sendSuccess(
        { rules: todayRules, context },
        "Today's active day discounts fetched",
      );
    }

    return sendSuccess(
      { rules, context },
      "Day discounts fetched successfully",
    );
  } catch (error) {
    logger.error("Failed to fetch day discounts", error);
    return sendError(error, "Failed to fetch day discounts", 500);
  }
}, ALLOWED_READ_ROLES);

export const POST = withAuth(async (request) => {
  try {
    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can manage day discounts",
        403,
      );
    }

    await connectDB();
    const restaurantId = request.restaurant;
    const employeeId = request.employeeId || request.user?.id || null;
    const body = await request.json();

    const incomingRules = Array.isArray(body?.rules) ? body.rules : [];
    if (incomingRules.length === 0) {
      return sendError(
        new Error("Validation Error"),
        "At least one discount rule is required",
        400,
      );
    }

    const scheduleType = ["weekly", "monthly", "custom"].includes(
      body?.scheduleType,
    )
      ? body.scheduleType
      : "weekly";
    const context = getTodayDayContext();
    const monthYear =
      scheduleType === "monthly"
        ? String(body?.monthYear || context.monthYear)
        : null;
    const customStartDate =
      scheduleType === "custom" &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(body?.customStartDate || "").trim())
        ? String(body.customStartDate).trim()
        : null;
    const customEndDate =
      scheduleType === "custom" &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(body?.customEndDate || "").trim())
        ? String(body.customEndDate).trim()
        : null;
    const customDates =
      scheduleType === "custom" && Array.isArray(body?.customDates)
        ? body.customDates
            .map((d) => String(d || "").trim())
            .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        : [];

    if (
      scheduleType === "custom" &&
      !(customStartDate && customEndDate) &&
      customDates.length === 0
    ) {
      return sendError(
        new Error("Validation Error"),
        "Select both start and end dates",
        400,
      );
    }
    if (
      scheduleType === "custom" &&
      customStartDate &&
      customEndDate &&
      customStartDate > customEndDate
    ) {
      return sendError(
        new Error("Validation Error"),
        "Start date cannot be after end date",
        400,
      );
    }

    const normalized = [];
    for (const r of incomingRules) {
      const dayOfWeek = DAYS_OF_WEEK.includes(r?.dayOfWeek)
        ? r.dayOfWeek
        : null;
      const targetType = ["category", "product"].includes(r?.targetType)
        ? r.targetType
        : null;
      const categoryId = targetType === "category" ? cleanId(r?.categoryId || r?.category) : null;
      const productId = targetType === "product" ? cleanId(r?.productId || r?.product) : null;
      const discountType = ["percent", "amount"].includes(r?.discountType)
        ? r.discountType
        : null;
      const value = Number(r?.value);
      const existingId = cleanId(r?._id);

      if (!dayOfWeek || !targetType || !discountType || !Number.isFinite(value) || value <= 0) {
        return sendError(
          new Error("Validation Error"),
          "Each discount rule must have a valid day, target, type, and positive value",
          400,
        );
      }
      if (discountType === "percent" && value > 100) {
        return sendError(
          new Error("Validation Error"),
          "Percentage discount cannot exceed 100%",
          400,
        );
      }
      if (targetType === "category" && !categoryId) {
        return sendError(new Error("Validation Error"), "Category is required", 400);
      }
      if (targetType === "product" && !productId) {
        return sendError(new Error("Validation Error"), "Product is required", 400);
      }

      normalized.push({
        existingId,
        dayOfWeek,
        targetType,
        categoryId,
        productId,
        discountType,
        value,
        isActive: typeof r?.isActive === "boolean" ? r.isActive : true,
      });
    }

    // Load existing active DayDiscounts and Products with Coupon discounts for conflict detection
    const [existingDayDiscounts, productsWithCoupon, categories] = await Promise.all([
      DayDiscount.find({ restaurant: restaurantId, isActive: true })
        .populate("category", "name")
        .populate("product", "name productCode")
        .lean(),
      Product.find({
        restaurant: restaurantId,
        discount: { $ne: null },
        discountActive: { $ne: false },
      })
        .populate({ path: "discount", model: Coupon, select: "code discountType value status" })
        .select("name productCode category discount discountActive")
        .lean(),
      Category.find({ restaurant: restaurantId }).select("name").lean(),
    ]);

    const categoryNameMap = new Map(
      categories.map((c) => [String(c._id), c.name]),
    );

    const conflicts = [];
    const conflictingDayDiscountIds = new Set();
    const conflictingProductIdsForCoupon = new Set();

    for (let idx = 0; idx < normalized.length; idx++) {
      const rule = normalized[idx];
      const ruleConflicts = [];

      // 1. Check existing DayDiscount conflicts on the same day
      for (const ex of existingDayDiscounts) {
        if (rule.existingId && String(ex._id) === rule.existingId) continue;
        if (ex.dayOfWeek !== rule.dayOfWeek) continue;

        const sameCategory =
          rule.targetType === "category" &&
          ex.targetType === "category" &&
          String(ex.category?._id || ex.category) === rule.categoryId;
        const sameProduct =
          rule.targetType === "product" &&
          ex.targetType === "product" &&
          String(ex.product?._id || ex.product) === rule.productId;

        if (sameCategory || sameProduct) {
          conflictingDayDiscountIds.add(String(ex._id));
          ruleConflicts.push({
            kind: "day_discount",
            existingId: String(ex._id),
            dayOfWeek: ex.dayOfWeek,
            targetName:
              ex.targetType === "category"
                ? ex.category?.name || "Category"
                : ex.product?.name || "Product",
            discountType: ex.discountType,
            value: ex.value,
          });
        }
      }

      // 2. Check existing Product.discount (Coupon) conflicts
      for (const prod of productsWithCoupon) {
        if (!prod.discount || prod.discount.status === "Inactive") continue;
        const matchesProduct =
          rule.targetType === "product" && String(prod._id) === rule.productId;
        const matchesCategory =
          rule.targetType === "category" &&
          String(prod.category) === rule.categoryId;

        if (matchesProduct || matchesCategory) {
          conflictingProductIdsForCoupon.add(String(prod._id));
          ruleConflicts.push({
            kind: "product_coupon",
            productId: String(prod._id),
            targetName: prod.name,
            couponCode: prod.discount.code,
            discountType: prod.discount.discountType,
            value: prod.discount.value,
          });
        }
      }

      if (ruleConflicts.length > 0) {
        conflicts.push({
          ruleIndex: idx,
          dayOfWeek: rule.dayOfWeek,
          targetType: rule.targetType,
          targetLabel:
            rule.targetType === "category"
              ? categoryNameMap.get(rule.categoryId) || "Category"
              : ruleConflicts[0]?.targetName || "Product",
          items: ruleConflicts,
        });
      }
    }

    if (body?.checkConflicts === true && conflicts.length > 0) {
      return sendSuccess(
        { hasConflicts: true, conflicts },
        "Conflicts detected",
      );
    }

    const policy = body?.policy || "apply_new"; // 'keep_existing' | 'apply_new' | 'remove_previous'
    const conflictIndexSet = new Set(conflicts.map((c) => c.ruleIndex));

    if (policy === "remove_previous") {
      if (conflictingDayDiscountIds.size > 0) {
        await DayDiscount.updateMany(
          {
            _id: { $in: Array.from(conflictingDayDiscountIds) },
            restaurant: restaurantId,
          },
          { $set: { isActive: false, updatedBy: employeeId } },
        );
      }
      if (conflictingProductIdsForCoupon.size > 0) {
        await Product.updateMany(
          {
            _id: { $in: Array.from(conflictingProductIdsForCoupon) },
            restaurant: restaurantId,
          },
          { $set: { discountActive: false, updatedBy: employeeId } },
        );
      }
    }

    const savedIds = [];
    for (let idx = 0; idx < normalized.length; idx++) {
      if (policy === "keep_existing" && conflictIndexSet.has(idx)) {
        continue;
      }

      const rule = normalized[idx];
      const payload = {
        restaurant: restaurantId,
        dayOfWeek: rule.dayOfWeek,
        targetType: rule.targetType,
        category: rule.targetType === "category" ? rule.categoryId : null,
        product: rule.targetType === "product" ? rule.productId : null,
        discountType: rule.discountType,
        value: rule.value,
        scheduleType,
        monthYear,
        customStartDate,
        customEndDate,
        customDates,
        isActive: rule.isActive,
        updatedBy: employeeId,
      };

      if (rule.existingId) {
        const updated = await DayDiscount.findOneAndUpdate(
          { _id: rule.existingId, restaurant: restaurantId },
          { $set: payload },
          { new: true },
        );
        if (updated) {
          savedIds.push(updated._id);
          continue;
        }
      }

      const created = await DayDiscount.create({
        ...payload,
        createdBy: employeeId,
      });
      savedIds.push(created._id);
    }

    const allRules = await DayDiscount.find({
      restaurant: restaurantId,
    })
      .populate("category", "name")
      .populate("product", "name productCode category")
      .sort({ dayOfWeek: 1, createdAt: 1 })
      .lean();

    return sendSuccess(
      { hasConflicts: false, rules: allRules, savedCount: savedIds.length },
      "Day discounts saved successfully",
      201,
    );
  } catch (error) {
    logger.error("Failed to save day discounts", error);
    return sendError(error, "Failed to save day discounts", 500);
  }
}, ["ADMIN", "MANAGER"]);

export const PATCH = withAuth(async (request) => {
  try {
    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can update day discounts",
        403,
      );
    }

    await connectDB();
    const restaurantId = request.restaurant;
    const employeeId = request.employeeId || request.user?.id || null;
    const body = await request.json();
    const id = cleanId(body?._id || body?.id);

    if (!id) {
      return sendError(new Error("Validation Error"), "Rule ID is required", 400);
    }

    const update = { updatedBy: employeeId };
    if (DAYS_OF_WEEK.includes(body?.dayOfWeek)) update.dayOfWeek = body.dayOfWeek;
    if (["category", "product"].includes(body?.targetType)) {
      update.targetType = body.targetType;
      update.category = body.targetType === "category" ? cleanId(body?.categoryId || body?.category) : null;
      update.product = body.targetType === "product" ? cleanId(body?.productId || body?.product) : null;
    }
    if (["percent", "amount"].includes(body?.discountType)) {
      update.discountType = body.discountType;
    }
    if (body?.value !== undefined) {
      const val = Number(body.value);
      if (!Number.isFinite(val) || val <= 0) {
        return sendError(new Error("Validation Error"), "Discount value must be positive", 400);
      }
      update.value = val;
    }
    if (["weekly", "monthly", "custom"].includes(body?.scheduleType)) {
      update.scheduleType = body.scheduleType;
      update.monthYear = body.scheduleType === "monthly" ? body.monthYear || null : null;
      update.customDates =
        body.scheduleType === "custom" && Array.isArray(body.customDates)
          ? body.customDates
          : [];
    }
    if (typeof body?.isActive === "boolean") update.isActive = body.isActive;

    const updated = await DayDiscount.findOneAndUpdate(
      { _id: id, restaurant: restaurantId },
      { $set: update },
      { new: true },
    )
      .populate("category", "name")
      .populate("product", "name productCode category")
      .lean();

    if (!updated) {
      return sendError(new Error("Not Found"), "Day discount rule not found", 404);
    }

    return sendSuccess({ rule: updated }, "Day discount updated");
  } catch (error) {
    logger.error("Failed to update day discount", error);
    return sendError(error, "Failed to update day discount", 500);
  }
}, ["ADMIN", "MANAGER"]);

export const DELETE = withAuth(async (request) => {
  try {
    if (!isDayDiscountManagerRole(request.role)) {
      return sendError(
        new Error("Forbidden"),
        "Only Manager Terminal or Admin roles can delete day discounts",
        403,
      );
    }

    await connectDB();
    const restaurantId = request.restaurant;
    const employeeId = request.employeeId || request.user?.id || null;
    const { searchParams } = new URL(request.url);
    const id = cleanId(searchParams.get("id"));

    if (!id) {
      return sendError(new Error("Validation Error"), "Rule ID is required", 400);
    }

    const deleted = await DayDiscount.findOneAndDelete({
      _id: id,
      restaurant: restaurantId,
    });

    if (!deleted) {
      return sendError(new Error("Not Found"), "Day discount rule not found", 404);
    }

    return sendSuccess({ id }, "Day discount deleted");
  } catch (error) {
    logger.error("Failed to delete day discount", error);
    return sendError(error, "Failed to delete day discount", 500);
  }
}, ["ADMIN", "MANAGER"]);
