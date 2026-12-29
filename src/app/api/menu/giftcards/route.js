import { withAuth } from "@/utils/auth";
import Giftcard from "@/models/menu/Giftcard";
import Order from "@/models/Order";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { sendGiftCardIssuedEmail } from "@/lib/brevo/sendGiftCardIssuedEmail";
import mongoose from "mongoose";
import { randomBytes } from "crypto";
import {
  checkRateLimit,
  clientIpFromRequest,
  rateLimitResponse,
} from "@/lib/rateLimit";

function isAdminOrManagerOrStaff(role) {
  const upper = String(role || "").trim().toUpperCase();
  return isAdminOrManager(role) || upper === "STAFF";
}

function isAdminOrManager(role) {
  const upper = String(role || "").trim().toUpperCase();
  return (
    upper === "ADMIN" ||
    upper === "SUPER ADMIN" ||
    upper === "MANAGER" ||
    upper === "MASTER TERMINAL" ||
    upper === "MANAGER TERMINAL"
  );
}

async function historyWithOrderNumbers(history, restaurantId) {
  const rows = Array.isArray(history) ? history : [];
  const missingIds = [
    ...new Set(
      rows
        .filter((h) => h?.orderId && !h?.orderNumber)
        .map((h) => String(h.orderId)),
    ),
  ].filter((id) => mongoose.Types.ObjectId.isValid(id));

  if (missingIds.length === 0) {
    return rows.map((h) => ({
      usedAt: h.usedAt,
      amountUsed: h.amountUsed,
      balanceAfter: h.balanceAfter,
      orderId: h.orderId || null,
      orderNumber: h.orderNumber || null,
      note: h.note || null,
    }));
  }

  const orders = await Order.find({
    _id: { $in: missingIds },
    restaurantId,
  })
    .select("_id orderNumber originalOrderNumber isActive")
    .lean();

  const byId = new Map(
    orders.map((o) => [
      String(o._id),
      o.isActive === false
        ? o.originalOrderNumber || o.orderNumber
        : o.orderNumber,
    ])
  );

  return rows.map((h) => {
    const orderNumber =
      h.orderNumber ||
      (h.orderId ? byId.get(String(h.orderId)) : null) ||
      null;
    return {
      usedAt: h.usedAt,
      amountUsed: h.amountUsed,
      balanceAfter: h.balanceAfter,
      orderId: h.orderId || null,
      orderNumber,
      note: h.note || null,
    };
  });
}

// Helper to generate a short, easy-to-type random code (e.g. TB-K4M9R)
const generateGiftCardCode = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Removed O, I, 0, 1

  const randomPart = (length) => {
    const buf = randomBytes(length);
    let out = "";
    for (let i = 0; i < length; i++) out += chars[buf[i] % chars.length];
    return out;
  };

  return `TB-${randomPart(5)}`;
};

const VALID_PAYMENT_METHODS = ["Cash", "Card"];
const VALID_CARD_TYPES = ["Mastercard", "Visa", "Debit"];

function normalizePaymentFields(rawMethod, rawCardType) {
  if (rawMethod === undefined || rawMethod === null || rawMethod === "") {
    return { error: "Payment mode (Cash or Card) is required" };
  }
  const paymentMethod = String(rawMethod).trim();
  if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
    return { error: "Payment mode must be Cash or Card" };
  }
  if (paymentMethod === "Cash") {
    return { paymentMethod: "Cash", cardType: null };
  }
  const cardType = rawCardType ? String(rawCardType).trim() : "";
  if (!VALID_CARD_TYPES.includes(cardType)) {
    return { error: "Card type must be Mastercard, Visa, or Debit" };
  }
  return { paymentMethod: "Card", cardType };
}

/**
 * Parse a YYYY-MM-DD calendar date as 12:00 UTC so it lands on the exact
 * same business day in both restaurant timezone (e.g. America/Toronto)
 * and admin browser timezones (e.g. Asia/Kolkata).
 */
function parseIssueDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (match) {
    const [, y, m, d] = match.map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// GET - Lookup by code (POS), search active issued cards (POS), or list/batch views (admin)
export const GET = withAuth(async (request) => {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page")) || 1;
    const limit = parseInt(searchParams.get("limit")) || 10;
    const view = searchParams.get("view"); // 'flat' for all giftcards without batch grouping
    const code = searchParams.get("code");
    const purpose = searchParams.get("purpose") || "redeem";

    // POS search for active, issued, non-expired gift cards with remaining balance
    if (purpose === "search") {
      const ip = clientIpFromRequest(request);
      const limited = checkRateLimit({
        key: `giftcard-search:${request.restaurant}:${ip}`,
        limit: 60,
        windowMs: 60_000,
      });
      if (!limited.ok) {
        return rateLimitResponse(limited.retryAfterSec, "Too many gift card searches");
      }

      const q = String(searchParams.get("q") || searchParams.get("search") || "").trim();
      const now = new Date();
      const andClauses = [
        {
          $or: [
            { validFrom: null },
            { validFrom: { $exists: false } },
            { validFrom: { $lte: now } },
          ],
        },
        {
          $or: [
            { validUntil: null },
            { validUntil: { $exists: false } },
            { validUntil: { $gte: now } },
          ],
        },
        {
          $or: [
            { balance: { $gt: 0 } },
            {
              $and: [
                { $or: [{ balance: null }, { balance: { $exists: false } }] },
                { value: { $gt: 0 } },
              ],
            },
          ],
        },
      ];

      if (q) {
        const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const searchDigits = q.replace(/\D/g, "");
        const orClauses = [
          { code: { $regex: escaped, $options: "i" } },
          { name: { $regex: escaped, $options: "i" } },
          { recipientName: { $regex: escaped, $options: "i" } },
          { recipientEmail: { $regex: escaped, $options: "i" } },
          { recipientPhone: { $regex: escaped, $options: "i" } },
        ];
        if (searchDigits.length >= 3) {
          const digitPattern = searchDigits
            .split("")
            .map((d) => `${d}[\\s\\-().]*`)
            .join("");
          orClauses.push({ recipientPhone: { $regex: digitPattern, $options: "i" } });
        }
        andClauses.push({ $or: orClauses });
      }

      const cards = await Giftcard.find({
        restaurant: request.restaurant,
        isIssued: true,
        status: "Active",
        $and: andClauses,
      })
        .select("_id code name value balance recipientName recipientEmail recipientPhone issueDate validFrom validUntil status")
        .sort({ issueDate: -1, createdAt: -1 })
        .limit(20)
        .lean();

      const normalized = cards.map((gc) => ({
        ...gc,
        balance: gc.balance != null ? gc.balance : gc.value,
      }));

      return sendSuccess({ giftcards: normalized }, "Gift cards retrieved successfully");
    }

    // Search unissued active gift cards by code, card name, or recipient name (for issue forms)
    if (purpose === "search-issue") {
      if (!isAdminOrManagerOrStaff(request.role)) {
        return sendError(
          new Error("Forbidden"),
          "Only managers/admins/staff can search unissued gift cards",
          403,
        );
      }

      const ip = clientIpFromRequest(request);
      const limited = checkRateLimit({
        key: `giftcard-search-issue:${request.restaurant}:${ip}`,
        limit: 60,
        windowMs: 60_000,
      });
      if (!limited.ok) {
        return rateLimitResponse(limited.retryAfterSec, "Too many gift card searches");
      }

      const q = String(searchParams.get("q") || searchParams.get("search") || "").trim();
      if (!q) {
        return sendSuccess(
          { giftcards: [] },
          "Enter a gift card code or name to search",
        );
      }

      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const query = {
        restaurant: request.restaurant,
        isIssued: { $ne: true },
        status: "Active",
        $or: [
          { code: { $regex: escaped, $options: "i" } },
          { name: { $regex: escaped, $options: "i" } },
          { recipientName: { $regex: escaped, $options: "i" } },
        ],
      };

      const cards = await Giftcard.find(query)
        .select(
          "_id code name value balance recipientName recipientEmail recipientPhone validFrom validUntil discountType status",
        )
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();

      const normalized = cards.map((gc) => ({
        ...gc,
        balance: gc.balance != null ? gc.balance : gc.value,
      }));

      return sendSuccess(
        { giftcards: normalized },
        "Unissued gift cards retrieved successfully",
      );
    }

    if (code) {
      const ip = clientIpFromRequest(request);
      const limited = checkRateLimit({
        key: `giftcard-lookup:${request.restaurant}:${ip}`,
        limit: 40,
        windowMs: 60_000,
      });
      if (!limited.ok) {
        return rateLimitResponse(limited.retryAfterSec, "Too many gift card lookups");
      }

      const normalizedCode = code.trim().toUpperCase();
      const purpose = searchParams.get("purpose") || "redeem";

      // Lookup unissued card for admin issue flow
      if (purpose === "issue") {
        if (!isAdminOrManager(request.role)) {
          return sendError(new Error("Forbidden"), "Only managers/admins can look up cards for issue", 403);
        }

        const giftcard = await Giftcard.findOne({
          restaurant: request.restaurant,
          code: normalizedCode,
        });

        if (!giftcard) {
          return sendError(
            new Error("Not Found"),
            "Gift card with this code was not found",
            404,
          );
        }

        if (giftcard.isIssued) {
          return sendError(
            new Error("Already Issued"),
            "This gift card has already been issued",
            400,
          );
        }

        if (giftcard.status !== "Active") {
          return sendError(
            new Error("Inactive"),
            "This gift card is inactive",
            400,
          );
        }

        return sendSuccess(
          {
            _id: giftcard._id,
            code: giftcard.code,
            name: giftcard.name,
            value: giftcard.value,
            balance: giftcard.balance ?? giftcard.value,
            validFrom: giftcard.validFrom,
            validUntil: giftcard.validUntil,
            discountType: giftcard.discountType,
          },
          "Gift card is valid and ready to issue",
        );
      }

      const giftcard = await Giftcard.findOne({
        restaurant: request.restaurant,
        code: normalizedCode,
        isIssued: true,
        status: "Active",
      });

      // Uniform failure message reduces gift-card code enumeration
      const invalidLookupMessage = "Gift card is invalid or cannot be used";

      if (!giftcard) {
        return sendError(new Error("Invalid"), invalidLookupMessage, 404);
      }

      const now = new Date();
      if (giftcard.validFrom && now < giftcard.validFrom) {
        return sendError(new Error("Invalid"), invalidLookupMessage, 404);
      }
      if (giftcard.validUntil && now > giftcard.validUntil) {
        return sendError(new Error("Invalid"), invalidLookupMessage, 404);
      }

      const currentBalance = giftcard.balance != null ? giftcard.balance : giftcard.value;
      if (currentBalance <= 0) {
        return sendError(new Error("Invalid"), invalidLookupMessage, 404);
      }

      // POS lookup for payment modal — include issued-to + history for staff confirmation
      const history = await historyWithOrderNumbers(
        giftcard.history,
        request.restaurant,
      );

      return sendSuccess(
        {
          _id: giftcard._id,
          code: giftcard.code,
          name: giftcard.name,
          discountType: giftcard.discountType,
          value: giftcard.value,
          balance: currentBalance,
          status: giftcard.status,
          isIssued: giftcard.isIssued,
          recipientName: giftcard.recipientName || "",
          recipientEmail: giftcard.recipientEmail || "",
          recipientPhone: giftcard.recipientPhone || "",
          issueDate: giftcard.issueDate || null,
          validFrom: giftcard.validFrom,
          validUntil: giftcard.validUntil,
          history,
        },
        "Giftcard retrieved successfully"
      );
    }

    // Listing all cards/batches is admin/manager/staff only (flat view allowed for staff)
    if (!isAdminOrManagerOrStaff(request.role)) {
      return sendError(new Error("Forbidden"), "Only managers/admins/staff can list gift cards", 403);
    }

    if (view === "flat") {
      const search = String(searchParams.get("search") || searchParams.get("q") || "").trim();
      const match = {
        restaurant: new mongoose.Types.ObjectId(request.restaurant),
        isIssued: true,
      };

      if (search) {
        const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const searchDigits = search.replace(/\D/g, "");
        const or = [
          { code: { $regex: escaped, $options: "i" } },
          { name: { $regex: escaped, $options: "i" } },
          { recipientName: { $regex: escaped, $options: "i" } },
          { recipientEmail: { $regex: escaped, $options: "i" } },
          { recipientPhone: { $regex: escaped, $options: "i" } },
        ];
        // Digits-only match so "5190000000" hits "+1 519-000-0000"
        if (searchDigits.length >= 3) {
          const digitPattern = searchDigits
            .split("")
            .map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
            .join("\\D*");
          or.push({
            recipientPhone: { $regex: digitPattern, $options: "i" },
          });
        }
        match.$or = or;
      }

      const pipeline = [
        { $match: match },
        { $sort: { createdAt: -1 } },
        {
          $facet: {
            metadata: [{ $count: "total" }, { $addFields: { page } }],
            data: [{ $skip: (page - 1) * limit }, { $limit: limit }]
          }
        }
      ];

      const result = await Giftcard.aggregate(pipeline);
      const metadata = result[0].metadata[0] || { total: 0, page };
      const data = result[0].data;

      const giftcards = await Promise.all(
        data.map(async (gc) => ({
          ...gc,
          history: await historyWithOrderNumbers(gc.history, request.restaurant),
        })),
      );

      return sendSuccess({
        giftcards,
        pagination: {
          total: metadata.total,
          page: metadata.page,
          limit,
          totalPages: Math.ceil(metadata.total / limit)
        }
      }, "Giftcards retrieved successfully");
    }

    // Aggregate by batchId (Default View)
    const batchSearch = String(searchParams.get("search") || searchParams.get("q") || "").trim();
    const batchMatch = {
      restaurant: new mongoose.Types.ObjectId(request.restaurant),
    };
    if (batchSearch) {
      const escaped = batchSearch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const searchDigits = batchSearch.replace(/\D/g, "");
      const regex = new RegExp(escaped, "i");
      const or = [
        { name: regex },
        { code: regex },
        { status: regex },
        { recipientName: regex },
        { recipientEmail: regex },
        { recipientPhone: regex },
      ];
      if (searchDigits.length >= 3) {
        const digitPattern = searchDigits
          .split("")
          .map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("\\D*");
        or.push({ recipientPhone: { $regex: digitPattern, $options: "i" } });
      }
      batchMatch.$or = or;
    }

    const pipeline = [
      { $match: batchMatch },
      {
        $group: {
          _id: "$batchId",
          name: { $first: "$name" },
          codes: { $push: "$code" },
          discountType: { $first: "$discountType" },
          value: { $first: "$value" },
          validFrom: { $first: "$validFrom" },
          validUntil: { $first: "$validUntil" },
          status: { $first: "$status" },
          count: { $sum: 1 },
          issueDate: { $first: "$issueDate" },
          createdAt: { $first: "$createdAt" }
        }
      },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          metadata: [{ $count: "total" }, { $addFields: { page } }],
          data: [{ $skip: (page - 1) * limit }, { $limit: limit }]
        }
      }
    ];

    const result = await Giftcard.aggregate(pipeline);
    const metadata = result[0].metadata[0] || { total: 0, page };
    const data = result[0].data;

    return sendSuccess({
      batches: data,
      pagination: {
        total: metadata.total,
        page: metadata.page,
        limit,
        totalPages: Math.ceil(metadata.total / limit)
      }
    }, "Giftcard batches retrieved successfully");
  } catch (error) {
    logger.error("Failed to list giftcards", error);
    return sendError(error, "Failed to retrieve giftcards", 500);
  }
}, ["ADMIN", "MANAGER", "STAFF", "EMPLOYEE", "SERVER", "BARTENDER"]);

// POST - Create one or multiple giftcards
export const POST = withAuth(async (request) => {
  try {
    const data = await request.json();
    const { name, discountType, value, validFrom, validUntil, count = 1, recipientName, recipientPhone, recipientEmail, issueDate, code, paymentMethod, cardType } = data;

    if (!discountType || value === undefined || value === null || value === "") {
      return sendError(new Error("Missing fields"), "Discount type and value are required", 400);
    }

    const numericValue = Math.round(Number(value) * 100) / 100;
    if (Number.isNaN(numericValue) || numericValue < 0) {
      return sendError(new Error("Invalid Value"), "Gift card value must be 0 or greater", 400);
    }

    let normalizedPayment = { paymentMethod: null, cardType: null };
    if (paymentMethod !== undefined && paymentMethod !== null && paymentMethod !== "") {
      const check = normalizePaymentFields(paymentMethod, cardType);
      if (check.error) {
        return sendError(new Error("Validation Error"), check.error, 400);
      }
      normalizedPayment = check;
    }

    const numToGenerate = parseInt(count);
    if (isNaN(numToGenerate) || numToGenerate < 1 || numToGenerate > 100) {
      return sendError(new Error("Invalid Count"), "Count must be between 1 and 100", 400);
    }

    const batchId = new mongoose.Types.ObjectId().toString();
    const giftcardsToInsert = [];
    for (let i = 0; i < numToGenerate; i++) {
      giftcardsToInsert.push({
        restaurant: request.restaurant,
        batchId,
        code: (code && numToGenerate === 1) ? code : generateGiftCardCode(),
        name: name || "Gift Card",
        recipientName,
        recipientPhone,
        recipientEmail,
        issueDate: issueDate || new Date(),
        isIssued: !!recipientName || !!recipientEmail,
        paymentMethod: normalizedPayment.paymentMethod,
        cardType: normalizedPayment.cardType,
        discountType,
        value: numericValue,
        balance: numericValue,
        validFrom,
        validUntil,
        status: "Active",
        createdBy: request.user.id
      });
    }

    const createdGiftcards = await Giftcard.insertMany(giftcardsToInsert);

    logger.info(`Generated ${numToGenerate} giftcard(s) in batch ${batchId}`);
    return sendSuccess(createdGiftcards, `Successfully generated ${numToGenerate} giftcard(s)`, 201);
  } catch (error) {
    if (error.code === 11000) {
      return sendError(new Error("Duplicate Code"), "A gift card with this code already exists. Please use a different code.", 409);
    }
    logger.error("Failed to generate giftcards", error);
    return sendError(error, "Failed to generate giftcards", 500);
  }
}, ["ADMIN", "SUPER ADMIN", "MANAGER", "MASTER TERMINAL", "MANAGER TERMINAL"]);

// PATCH - Issue an existing giftcard or update an issued giftcard's details/status
export const PATCH = withAuth(async (request) => {
  try {
    const data = await request.json();

    // Update an individual giftcard (details and/or status) when `id` is provided
    if (data.id) {
      if (!mongoose.Types.ObjectId.isValid(data.id)) {
        return sendError(new Error("Invalid ID"), "Invalid gift card ID", 400);
      }

      const giftcard = await Giftcard.findOne({
        _id: data.id,
        restaurant: request.restaurant,
      });

      if (!giftcard) {
        return sendError(new Error("Not Found"), "Gift card not found", 404);
      }

      const previousEmail = String(giftcard.recipientEmail || "").trim().toLowerCase();

      if (data.recipientName !== undefined) {
        const trimmedName = String(data.recipientName).trim();
        if (!trimmedName) {
          return sendError(new Error("Validation Error"), "Recipient name is required", 400);
        }
        giftcard.recipientName = trimmedName;
      }

      if (data.value !== undefined) {
        const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
        const newValue = r2(data.value);
        if (data.value === "" || data.value === null || Number.isNaN(Number(data.value)) || newValue < 0) {
          return sendError(new Error("Validation Error"), "Amount must be 0 or greater", 400);
        }
        const history = Array.isArray(giftcard.history) ? giftcard.history : [];
        const totalUsed = history.reduce((sum, h) => sum + (Number(h?.amountUsed) || 0), 0);
        giftcard.value = newValue;
        giftcard.balance = r2(Math.max(0, newValue - totalUsed));
      }

      if (data.recipientPhone !== undefined) {
        giftcard.recipientPhone = String(data.recipientPhone || "").trim();
      }

      if (data.recipientEmail !== undefined) {
        giftcard.recipientEmail = String(data.recipientEmail || "").trim();
      }

      if (data.issueDate !== undefined) {
        const parsedDate = data.issueDate ? parseIssueDate(data.issueDate) : null;
        if (data.issueDate && !parsedDate) {
          return sendError(new Error("Validation Error"), "Invalid issue date", 400);
        }
        if (parsedDate) {
          giftcard.issueDate = parsedDate;
        }
      }

      if (data.status !== undefined) {
        if (!["Active", "Inactive"].includes(data.status)) {
          return sendError(new Error("Validation Error"), "Status must be Active or Inactive", 400);
        }
        giftcard.status = data.status;
      }

      if (data.paymentMethod !== undefined) {
        if (data.paymentMethod === null || data.paymentMethod === "") {
          giftcard.paymentMethod = null;
          giftcard.cardType = null;
        } else {
          const check = normalizePaymentFields(data.paymentMethod, data.cardType);
          if (check.error) {
            return sendError(new Error("Validation Error"), check.error, 400);
          }
          giftcard.paymentMethod = check.paymentMethod;
          giftcard.cardType = check.cardType;
        }
      }

      giftcard.updatedBy = request.user.id;
      await giftcard.save();

      const nextEmail = String(giftcard.recipientEmail || "").trim();
      const emailChanged =
        Boolean(nextEmail) && nextEmail.toLowerCase() !== previousEmail;
      let emailSent = false;

      if (giftcard.isIssued && emailChanged) {
        try {
          await sendGiftCardIssuedEmail({
            email: nextEmail,
            recipientName: giftcard.recipientName,
            recipientPhone: giftcard.recipientPhone,
            cardName: giftcard.name,
            code: giftcard.code,
            value: giftcard.value,
            issueDate: giftcard.issueDate,
            validFrom: giftcard.validFrom,
            validUntil: giftcard.validUntil,
            paymentMethod: giftcard.paymentMethod,
            cardType: giftcard.cardType,
          });
          emailSent = true;
        } catch (emailErr) {
          logger.error(`Gift card updated but email failed for ${giftcard.code}`, emailErr);
        }
      }

      logger.info(`Updated giftcard ${giftcard.code}`);
      return sendSuccess(
        { ...giftcard.toObject(), emailSent },
        emailSent
          ? "Gift card updated and email sent to recipient"
          : "Gift card updated successfully",
      );
    }

    const { code, value, recipientName, recipientPhone, recipientEmail, issueDate, paymentMethod, cardType } = data;

    if (!code || !recipientName) {
      return sendError(new Error("Missing fields"), "Giftcard code and recipient name are required", 400);
    }

    const paymentCheck = normalizePaymentFields(paymentMethod, cardType);
    if (paymentCheck.error) {
      return sendError(new Error("Validation Error"), paymentCheck.error, 400);
    }

    const normalizedCode = String(code).trim().toUpperCase();
    const giftcard = await Giftcard.findOne({
      restaurant: request.restaurant,
      code: normalizedCode,
    });

    if (!giftcard) {
      return sendError(new Error("Not Found"), "Gift card with this code was not found", 404);
    }

    if (giftcard.isIssued) {
      return sendError(new Error("Already Issued"), "This gift card has already been issued", 400);
    }

    if (value !== undefined && value !== null && value !== "") {
      const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
      const newValue = r2(value);
      if (Number.isNaN(Number(value)) || newValue < 0) {
        return sendError(new Error("Validation Error"), "Amount must be 0 or greater", 400);
      }
      giftcard.value = newValue;
      giftcard.balance = newValue;
    }

    giftcard.recipientName = recipientName;
    giftcard.recipientPhone = recipientPhone;
    giftcard.recipientEmail = recipientEmail?.trim() || "";
    giftcard.issueDate = parseIssueDate(issueDate) || new Date();
    giftcard.paymentMethod = paymentCheck.paymentMethod;
    giftcard.cardType = paymentCheck.cardType;
    giftcard.isIssued = true;
    if (giftcard.balance == null) {
      giftcard.balance = giftcard.value;
    }

    await giftcard.save();

    let emailSent = false;
    if (recipientEmail?.trim()) {
      try {
        await sendGiftCardIssuedEmail({
          email: recipientEmail.trim(),
          recipientName,
          recipientPhone: giftcard.recipientPhone,
          cardName: giftcard.name,
          code: giftcard.code,
          value: giftcard.value,
          issueDate: giftcard.issueDate,
          validFrom: giftcard.validFrom,
          validUntil: giftcard.validUntil,
          paymentMethod: giftcard.paymentMethod,
          cardType: giftcard.cardType,
        });
        emailSent = true;
      } catch (emailErr) {
        logger.error(`Gift card issued but email failed for ${normalizedCode}`, emailErr);
      }
    }

    logger.info(`Issued giftcard ${normalizedCode} to ${recipientName}`);
    return sendSuccess(
      { ...giftcard.toObject(), emailSent },
      emailSent
        ? `Successfully issued gift card to ${recipientName} and sent email`
        : `Successfully issued gift card to ${recipientName}`,
    );
  } catch (error) {
    logger.error("Failed to issue giftcard", error);
    return sendError(error, "Failed to issue gift card", 500);
  }
}, ["ADMIN", "SUPER ADMIN", "MANAGER", "MASTER TERMINAL", "MANAGER TERMINAL", "STAFF"]);
