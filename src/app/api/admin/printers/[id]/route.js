import { withAuth } from "@/utils/auth";
import PrinterConfig from "@/models/PrinterConfig";
import { normalizePrinterPayload } from "@/lib/printing/printerConfigNormalize";
import { cancelQueuedJobsForPrinter } from "@/lib/printing/printJobService";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";

const ADMIN_ROLES = ["ADMIN", "SUPER ADMIN", "MANAGER"];

export const GET = withAuth(async (request, { params }) => {
  try {
    const { id } = await params;
    const printer = await PrinterConfig.findOne({
      _id: id,
      restaurant: request.restaurant,
    }).lean();

    if (!printer) {
      return sendError(new Error("Not Found"), "Printer not found", 404);
    }

    return sendSuccess(printer, "Printer retrieved");
  } catch (error) {
    logger.error("Failed to get printer", error);
    return sendError(error, "Failed to retrieve printer", 500);
  }
}, ADMIN_ROLES);

export const PATCH = withAuth(async (request, { params }) => {
  try {
    const { id } = await params;
    const body = await request.json();

    const before = await PrinterConfig.findOne({
      _id: id,
      restaurant: request.restaurant,
    })
      .select("enabled")
      .lean();

    if (!before) {
      return sendError(new Error("Not Found"), "Printer not found", 404);
    }

    let updateData;
    if (
      body &&
      typeof body === "object" &&
      Object.keys(body).length === 1 &&
      Object.prototype.hasOwnProperty.call(body, "enabled")
    ) {
      updateData = { enabled: body.enabled !== false };
    } else {
      const normalized = normalizePrinterPayload(body);
      if (normalized.error) {
        return sendError(new Error("Validation"), normalized.error, 400);
      }
      updateData = normalized.data;
    }

    const printer = await PrinterConfig.findOneAndUpdate(
      { _id: id, restaurant: request.restaurant },
      updateData,
      { returnDocument: "after", runValidators: true },
    );

    if (!printer) {
      return sendError(new Error("Not Found"), "Printer not found", 404);
    }

    const wasEnabled = before?.enabled !== false;
    const nowDisabled = printer.enabled === false;
    if (wasEnabled && nowDisabled) {
      try {
        await cancelQueuedJobsForPrinter(printer._id, {
          restaurantId: request.restaurant,
        });
      } catch (cancelErr) {
        logger.error(
          "Failed to cancel queued jobs after disabling printer",
          cancelErr,
        );
      }
    }

    if (global.io && request.restaurant) {
      global.io.to(`restaurant:${request.restaurant}`).emit("PRINTER_CONFIG_UPDATED", {
        action: "updated",
        printerId: String(printer._id),
      });
    }

    return sendSuccess(printer, "Printer updated");
  } catch (error) {
    if (error?.code === 11000) {
      return sendError(
        new Error("Duplicate"),
        "A printer for this target already exists.",
        409,
      );
    }
    logger.error("Failed to update printer", error);
    return sendError(error, "Failed to update printer", 500);
  }
}, ADMIN_ROLES);

export const PUT = PATCH;

export const DELETE = withAuth(async (request, { params }) => {
  try {
    const { id } = await params;
    const printer = await PrinterConfig.findOneAndDelete({
      _id: id,
      restaurant: request.restaurant,
    });

    if (!printer) {
      return sendError(new Error("Not Found"), "Printer not found", 404);
    }

    try {
      await cancelQueuedJobsForPrinter(printer._id, {
        restaurantId: request.restaurant,
      });
    } catch (cancelErr) {
      logger.error(
        "Failed to cancel queued jobs after deleting printer",
        cancelErr,
      );
    }

    if (global.io && request.restaurant) {
      global.io.to(`restaurant:${request.restaurant}`).emit("PRINTER_CONFIG_UPDATED", {
        action: "deleted",
        printerId: String(printer._id),
      });
    }

    return sendSuccess(printer, "Printer deleted");
  } catch (error) {
    logger.error("Failed to delete printer", error);
    return sendError(error, "Failed to delete printer", 500);
  }
}, ADMIN_ROLES);
