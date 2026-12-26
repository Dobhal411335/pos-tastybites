import { withAuth } from "@/utils/auth";
import Head from "@/models/menu/Head";
import ProductHead from "@/models/menu/ProductHead";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { deleteImage } from "@/lib/cloudinary/deleteImage";
import { recordMenuDeletion } from "@/lib/menu/recordMenuDeletion";
import { emitMenuStale } from "@/lib/menu/menuStale";

// GET - List all heads
export const GET = withAuth(async (request) => {
  try {
    const { searchParams } = new URL(request.url);
    const activeOnly =
      searchParams.get("active") === "1" ||
      searchParams.get("status") === "Active";

    const query = { restaurant: request.restaurant };
    if (activeOnly) query.status = "Active";

    const heads = await Head.find(query).lean();
    heads.sort((a, b) => {
      const orderA = Number(a?.displayOrder) || 0;
      const orderB = Number(b?.displayOrder) || 0;
      if (orderA > 0 && orderB > 0) return orderA - orderB;
      if (orderA > 0) return -1;
      if (orderB > 0) return 1;
      return String(a?.name || "").localeCompare(String(b?.name || ""), undefined, {
        numeric: true,
        sensitivity: "base",
      });
    });
    return sendSuccess(heads, "Heads retrieved successfully");
  } catch (error) {
    logger.error("Failed to list heads", error);
    return sendError(error, "Failed to retrieve heads", 500);
  }
});

// POST - Create a new head
export const POST = withAuth(async (request) => {
  try {
    const data = await request.json();
    const { name, image, displayOrder } = data;

    if (!name) {
      return sendError(new Error("Missing name"), "Head name is required", 400);
    }

    // Check if head with same name already exists
    const existingHead = await Head.findOne({
      restaurant: request.restaurant,
      name: { $regex: new RegExp(`^${name.trim()}$`, 'i') }
    });

    if (existingHead) {
      return sendSuccess(existingHead, "Head already exists.", 200);
    }

    let nextOrder = Number(displayOrder);
    if (!Number.isFinite(nextOrder) || nextOrder <= 0) {
      const lastHead = await Head.findOne({ restaurant: request.restaurant })
        .sort({ displayOrder: -1 })
        .select("displayOrder")
        .lean();
      nextOrder = (Number(lastHead?.displayOrder) || 0) + 1;
    } else {
      nextOrder = Math.floor(nextOrder);
    }

    const newHead = await Head.create({
      restaurant: request.restaurant,
      name: name.trim(),
      displayOrder: nextOrder,
      ...(image?.url ? { image } : {}),
      createdBy: request.user.id
    });

    logger.info(`Head created: ${name}`);
    emitMenuStale(request.restaurant);
    return sendSuccess(newHead, "Head created successfully", 201);
  } catch (error) {
    logger.error("Failed to create head", error);
    return sendError(error, "Failed to create head", 500);
  }
}, ["ADMIN", "MANAGER"]);

// PUT - Update head
export const PUT = withAuth(async (request) => {
  try {
    const data = await request.json();
    const { _id, status, image, name, displayOrder } = data;

    if (!_id) {
      return sendError(new Error("Missing ID"), "Head ID is required", 400);
    }

    const updateData = { updatedBy: request.user.id };
    if (status) updateData.status = status;
    if (name !== undefined) updateData.name = String(name).trim();
    if (image !== undefined) updateData.image = image;
    if (displayOrder !== undefined) {
      const parsed = Number(displayOrder);
      updateData.displayOrder = Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
    }

    const updatedHead = await Head.findOneAndUpdate(
      { _id, restaurant: request.restaurant },
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!updatedHead) {
      return sendError(new Error("Not Found"), "Head not found", 404);
    }

    logger.info(`Head updated: ${_id}`);
    emitMenuStale(request.restaurant);
    return sendSuccess(updatedHead, "Head updated successfully");
  } catch (error) {
    logger.error("Failed to update head", error);
    return sendError(error, "Failed to update head", 500);
  }
}, ["ADMIN", "MANAGER"]);

// DELETE - Remove head
export const DELETE = withAuth(async (request) => {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return sendError(new Error("Missing ID"), "Head ID is required", 400);
    }

    const deleted = await Head.findOneAndDelete({ _id: id, restaurant: request.restaurant });

    if (!deleted) {
      return sendError(new Error("Not Found"), "Head not found", 404);
    }

    if (deleted.image?.key) {
      try { await deleteImage(deleted.image.key); } catch (e) { logger.error("Cloudinary delete error", e); }
    }

    // Cascade: remove product-head mappings tied to this head
    const mappings = await ProductHead.find({
      head: id,
      restaurant: request.restaurant,
    }).select("_id").lean();

    if (mappings.length > 0) {
      await ProductHead.deleteMany({
        head: id,
        restaurant: request.restaurant,
      });
      await Promise.all(
        mappings.map((m) =>
          recordMenuDeletion({
            restaurantId: request.restaurant,
            entityType: "productHead",
            entityId: m._id,
          }),
        ),
      );
    }

    await recordMenuDeletion({
      restaurantId: request.restaurant,
      entityType: "head",
      entityId: id,
    });

    emitMenuStale(request.restaurant);
    logger.info(`Head deleted: ${id}`);
    return sendSuccess(null, "Head deleted successfully");
  } catch (error) {
    logger.error("Failed to delete head", error);
    return sendError(error, "Failed to delete head", 500);
  }
}, ["ADMIN", "MANAGER"]);
