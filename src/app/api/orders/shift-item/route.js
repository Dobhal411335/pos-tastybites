import mongoose from "mongoose";
import { v4 as uuidv4 } from "uuid";
import { withAuth } from "@/utils/auth";
import Order from "@/models/Order";
import Table from "@/models/floor/Table";
import TableSession, {
  ensureSharedTableSessionIndex,
} from "@/models/floor/TableSession";
import Product from "@/models/menu/Product";
import TodaySpecial from "@/models/menu/TodaySpecial";
import Tax from "@/models/tax/Tax";
import OperationalAuditLog from "@/models/OperationalAuditLog";
import { resolveOperationalActor } from "@/lib/orders/resolveOperationalActor";
import { buildTaxBreakdownForOrder } from "@/lib/eod/buildTaxBreakdown";
import { getSocketServer } from "@/lib/socketServer";
import {
  getNextOrderNumber,
  getNextInvoiceNumber,
} from "@/utils/generateOrderNumber";
import {
  formatSessionTableLabel,
  resolveDocumentId,
} from "@/utils/orderDisplay";
import {
  collectSessionTableIds,
  sumSeatsForTableIds,
} from "@/lib/orders/sessionTables";
import {
  getItemLineTotal,
  customExtrasUnitTotal,
  choiceSelectionsUnitTotal,
  dressingSelectionsUnitTotal,
  addonChoiceSelectionsLineTotal,
  cartChoiceSelectionsKey,
  cartDressingSelectionsKey,
  cartCustomDataSelectionsKey,
  cartCustomExtrasKey,
} from "@/utils/productChoices";
import {
  getSessionOccupiedSeats,
  getTableSeatAvailability,
  isSeatReleased,
  isSeatSettled,
  normalizeSeatNumber,
  seatNumbersEqual,
  validateSeatNumbersForSession,
} from "@/lib/orders/seatHelpers";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function taxFromDocs(taxDocs = [], taxableBase, qty) {
  let total = 0;
  for (const t of taxDocs) {
    if (!t || String(t.status || "").toLowerCase() === "inactive") continue;
    const rate = Number(t.rate) || 0;
    const type = String(t.type || "Percentage").toLowerCase();
    if (type === "fixed") {
      total += rate * qty;
    } else {
      total += taxableBase * (rate / 100);
    }
  }
  return r2(total);
}

function itemsMatchForMerge(a, b) {
  return (
    String(a.menuItemId || "") === String(b.menuItemId || "") &&
    String(a.name || "") === String(b.name || "") &&
    String(a.size || "Standard") === String(b.size || "Standard") &&
    JSON.stringify(a.options || []) === JSON.stringify(b.options || []) &&
    seatNumbersEqual(a.seatNumber, b.seatNumber) &&
    String(a.notes || "") === String(b.notes || "") &&
    cartCustomExtrasKey(a.customExtras) === cartCustomExtrasKey(b.customExtras) &&
    cartChoiceSelectionsKey(a.choiceSelections) ===
      cartChoiceSelectionsKey(b.choiceSelections) &&
    cartCustomDataSelectionsKey(a.customDataSelections) ===
      cartCustomDataSelectionsKey(b.customDataSelections) &&
    cartChoiceSelectionsKey(a.addonChoiceSelections) ===
      cartChoiceSelectionsKey(b.addonChoiceSelections) &&
    cartDressingSelectionsKey(a.dressingSelections) ===
      cartDressingSelectionsKey(b.dressingSelections)
  );
}

async function recalculateOrderTotals(order, restaurantId) {
  const items = Array.isArray(order.items) ? order.items : [];
  const subTotal = r2(items.reduce((sum, item) => sum + getItemLineTotal(item), 0));
  order.subTotal = subTotal;

  if (Number(order.discountTotal || 0) > subTotal) {
    order.discountTotal = subTotal;
  }
  const discountTotal = r2(order.discountTotal || 0);
  const taxableRatio =
    subTotal > 0 ? Math.max(0, subTotal - discountTotal) / subTotal : 1;

  const productIds = [
    ...new Set(
      items
        .filter(
          (i) =>
            !i.isTodaySpecial &&
            !i.isOffer &&
            i.menuItemId &&
            mongoose.Types.ObjectId.isValid(i.menuItemId),
        )
        .map((i) => String(i.menuItemId)),
    ),
  ];
  const specialIds = [
    ...new Set(
      items
        .filter(
          (i) =>
            i.isTodaySpecial &&
            i.menuItemId &&
            mongoose.Types.ObjectId.isValid(i.menuItemId),
        )
        .map((i) => String(i.menuItemId)),
    ),
  ];

  const [products, specials, globalTaxes] = await Promise.all([
    productIds.length
      ? Product.find({ _id: { $in: productIds } }).populate("taxes").lean()
      : [],
    specialIds.length
      ? TodaySpecial.find({ _id: { $in: specialIds } }).populate("taxes").lean()
      : [],
    Tax.find({ restaurant: restaurantId, status: "Active" }).lean(),
  ]);

  const productMap = new Map(products.map((p) => [String(p._id), p]));
  const specialMap = new Map(specials.map((s) => [String(s._id), s]));

  let computedTaxTotal = 0;
  for (const item of items) {
    const qty = Math.max(1, Number(item.qty) || 1);
    const lineBase =
      (((Number(item.price) || 0) +
        customExtrasUnitTotal(item.customExtras) +
        choiceSelectionsUnitTotal(item) +
        dressingSelectionsUnitTotal(item)) *
        qty +
        addonChoiceSelectionsLineTotal(item)) *
      taxableRatio;

    const linked = item.isTodaySpecial
      ? specialMap.get(String(item.menuItemId))
      : productMap.get(String(item.menuItemId));
    const linkedTaxes = linked?.taxes?.filter(
      (t) => t && String(t.status || "").toLowerCase() !== "inactive",
    );

    let itemTax = 0;
    if (linkedTaxes && linkedTaxes.length > 0) {
      itemTax = taxFromDocs(linkedTaxes, lineBase, qty);
    } else if (globalTaxes.length > 0) {
      itemTax = taxFromDocs(globalTaxes, lineBase, qty);
    } else {
      itemTax = Number(item.tax) || 0;
    }
    item.tax = r2(itemTax);
    computedTaxTotal += item.tax;
  }

  order.taxTotal = r2(computedTaxTotal);
  order.totalAmount = r2(
    Math.max(
      0,
      subTotal -
        discountTotal +
        r2(order.taxTotal || 0) +
        r2(order.serviceChargeTotal || 0),
    ),
  );
  order.taxBreakdown = await buildTaxBreakdownForOrder(order, restaurantId);
}

function cloneItemForTarget(sourceItem, qtyToMove, movedSentQty, targetSeatNumber) {
  const plain =
    typeof sourceItem.toObject === "function"
      ? sourceItem.toObject()
      : { ...sourceItem };
  delete plain._id;
  return {
    ...plain,
    qty: qtyToMove,
    sentQty: movedSentQty,
    seatNumber: targetSeatNumber,
    cartId: `shift-${uuidv4().slice(0, 8)}-${Date.now().toString(36)}`,
  };
}

export const POST = withAuth(
  async (request) => {
    try {
      const body = await request.json();
      const {
        sourceOrderId,
        itemId,
        cartId,
        qtyToMove: rawQtyToMove,
        mode = "MOVE_TO_SESSION",
        targetSessionId,
        targetTableId,
        targetSeatNumber: rawTargetSeatNumber,
      } = body || {};

      if (!sourceOrderId) {
        return sendError(
          new Error("Missing field"),
          "sourceOrderId is required",
          400,
        );
      }

      const restaurantId = request.restaurant;
      await ensureSharedTableSessionIndex();

      const sourceOrder = await Order.findOne({
        _id: sourceOrderId,
        restaurantId,
        isActive: { $ne: false },
      });
      if (!sourceOrder) {
        return sendError(new Error("Not Found"), "Source order not found", 404);
      }

      const sourceSession = await TableSession.findOne({
        _id: sourceOrder.tableSession,
        restaurant: restaurantId,
        isSessionOpen: true,
      })
        .populate("primaryTable", "tableNumber seats floor")
        .populate("linkedTables", "tableNumber seats")
        .populate("floor", "name");

      if (!sourceSession) {
        return sendError(
          new Error("Invalid Session"),
          "Source table session is closed or invalid",
          400,
        );
      }

      // Locate item in sourceOrder.items
      const sourceIdx = sourceOrder.items.findIndex((it) => {
        if (itemId && it._id && String(it._id) === String(itemId)) return true;
        if (cartId && it.cartId && String(it.cartId) === String(cartId)) return true;
        return false;
      });
      if (sourceIdx < 0) {
        return sendError(
          new Error("Item Not Found"),
          "Item not found in source order",
          404,
        );
      }

      const sourceItem = sourceOrder.items[sourceIdx];
      const sourceQty = Math.max(1, Number(sourceItem.qty) || 1);
      const qtyToMove = Math.min(
        sourceQty,
        Math.max(1, Math.floor(Number(rawQtyToMove) || sourceQty)),
      );
      const sourceSeat = normalizeSeatNumber(sourceItem.seatNumber);

      if (
        isSeatSettled(sourceOrder.paymentSplits, sourceSeat, sourceOrder) ||
        isSeatReleased(sourceOrder.releasedSeats, sourceSeat)
      ) {
        return sendError(
          new Error("Seat Settled"),
          "Cannot shift items from an already paid or released seat",
          400,
        );
      }

      const targetSeatNumber = normalizeSeatNumber(rawTargetSeatNumber);
      const movedSentQty = Math.min(Number(sourceItem.sentQty) || 0, qtyToMove);
      const actor = await resolveOperationalActor(request);
      const employeeId = request.user?.id || actor.actorId;
      const io = getSocketServer();

      // CASE 1: Link an overflow table into sourceSession and keep same orderNumber
      if (mode === "LINK_OVERFLOW_TABLE") {
        if (!targetTableId) {
          return sendError(
            new Error("Missing field"),
            "targetTableId is required for overflow table linking",
            400,
          );
        }

        const targetTable = await Table.findOne({
          _id: targetTableId,
          restaurant: restaurantId,
        });
        if (!targetTable) {
          return sendError(
            new Error("Not Found"),
            "Target table not found",
            404,
          );
        }
        if (String(targetTable.floor) !== String(sourceSession.floor?._id || sourceSession.floor)) {
          return sendError(
            new Error("Invalid Floor"),
            "Overflow table must be on the same floor",
            400,
          );
        }

        const openOnTarget = await TableSession.find({
          restaurant: restaurantId,
          isSessionOpen: true,
          $or: [{ primaryTable: targetTable._id }, { linkedTables: targetTable._id }],
        }).lean();

        const alreadyLinked = collectSessionTableIds(sourceSession).includes(
          String(targetTable._id),
        );

        if (!alreadyLinked) {
          const avail = getTableSeatAvailability(targetTable, openOnTarget);
          if (avail.freeSeats.length < 1) {
            return sendError(
              new Error("No Seats"),
              `Table ${targetTable.tableNumber} has no free seats available`,
              409,
            );
          }
          if (!Array.isArray(sourceSession.linkedTables)) {
            sourceSession.linkedTables = [];
          }
          sourceSession.linkedTables.push(targetTable._id);
          if (targetTable.status !== "Occupied") {
            targetTable.status = "Occupied";
            await targetTable.save();
          }
        }

        // Ensure targetSeatNumber is within expanded guestCount
        const expandedSeatCount = await sumSeatsForTableIds(
          collectSessionTableIds(sourceSession),
        );
        const desiredSeat =
          targetSeatNumber != null
            ? targetSeatNumber
            : (Number(sourceSession.guestCount) || 1) + 1;

        if (desiredSeat > expandedSeatCount) {
          return sendError(
            new Error("Invalid Seat"),
            `Seat ${desiredSeat} exceeds combined table capacity (${expandedSeatCount})`,
            400,
          );
        }

        if (desiredSeat > (Number(sourceSession.guestCount) || 0)) {
          sourceSession.guestCount = desiredSeat;
        }
        const explicitSeats = getSessionOccupiedSeats(sourceSession);
        if (explicitSeats && !explicitSeats.includes(desiredSeat)) {
          sourceSession.occupiedSeats = [...explicitSeats, desiredSeat].sort(
            (a, b) => a - b,
          );
        }
        sourceSession.effectiveSeatCount = expandedSeatCount;
        await sourceSession.save();

        await sourceSession.populate("linkedTables", "tableNumber seats");
        const updatedTableLabel = formatSessionTableLabel(sourceSession);
        if (updatedTableLabel) {
          sourceOrder.tableNo = updatedTableLabel;
        }
        sourceOrder.guestCount = sourceSession.guestCount;

        // Shift item within sourceOrder
        const movedItem = cloneItemForTarget(
          sourceItem,
          qtyToMove,
          movedSentQty,
          desiredSeat,
        );
        if (qtyToMove < sourceQty) {
          sourceItem.qty = sourceQty - qtyToMove;
          sourceItem.sentQty = Math.max(
            0,
            (Number(sourceItem.sentQty) || 0) - movedSentQty,
          );
        } else {
          sourceOrder.items.splice(sourceIdx, 1);
        }

        const existingTarget = sourceOrder.items.find((it) =>
          itemsMatchForMerge(it, movedItem),
        );
        if (existingTarget) {
          existingTarget.qty = (Number(existingTarget.qty) || 0) + qtyToMove;
          existingTarget.sentQty =
            (Number(existingTarget.sentQty) || 0) + movedSentQty;
        } else {
          sourceOrder.items.push(movedItem);
        }

        await sourceOrder.save();

        await OperationalAuditLog.create({
          restaurantId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          action: "ORDER_ITEM_SHIFTED",
          floorId: sourceSession.floor?._id || sourceSession.floor,
          tableId: sourceSession.primaryTable?._id || sourceSession.primaryTable,
          tableSessionId: sourceSession._id,
          orderId: sourceOrder._id,
          previousValue: { seatNumber: sourceSeat, qty: qtyToMove },
          newValue: {
            mode,
            targetTableId: targetTable._id,
            seatNumber: desiredSeat,
            qty: qtyToMove,
          },
        });

        if (io) {
          const floorId = resolveDocumentId(sourceSession.floor);
          io.to(`floor:${floorId}`).emit("order:updated", {
            orderId: sourceOrder._id,
            sessionId: sourceSession._id,
          });
          io.to(`floor:${floorId}`).emit("table:occupied", {
            tableId: targetTable._id,
            sessionId: sourceSession._id,
          });
        }

        return sendSuccess(
          {
            sourceOrder: sourceOrder.toObject(),
            targetOrder: null,
            sourceSessionId: String(sourceSession._id),
            targetSessionId: String(sourceSession._id),
          },
          "Item shifted to overflow table seat under same order",
        );
      }

      // CASE 2: Same session seat shift
      const isSameSession =
        !targetSessionId ||
        String(targetSessionId) === String(sourceSession._id);
      if (isSameSession && !targetTableId) {
        if (seatNumbersEqual(sourceSeat, targetSeatNumber)) {
          return sendError(
            new Error("Same Seat"),
            "Item is already on that seat",
            400,
          );
        }

        if (
          isSeatSettled(sourceOrder.paymentSplits, targetSeatNumber, sourceOrder) ||
          isSeatReleased(sourceOrder.releasedSeats, targetSeatNumber)
        ) {
          return sendError(
            new Error("Seat Settled"),
            "Cannot shift items onto an already paid or released seat",
            400,
          );
        }

        const seatCheck = validateSeatNumbersForSession(
          [{ seatNumber: targetSeatNumber }],
          sourceSession,
        );
        if (!seatCheck.ok) {
          return sendError(new Error("Invalid Seat"), seatCheck.message, 400);
        }

        const movedItem = cloneItemForTarget(
          sourceItem,
          qtyToMove,
          movedSentQty,
          targetSeatNumber,
        );
        if (qtyToMove < sourceQty) {
          sourceItem.qty = sourceQty - qtyToMove;
          sourceItem.sentQty = Math.max(
            0,
            (Number(sourceItem.sentQty) || 0) - movedSentQty,
          );
        } else {
          sourceOrder.items.splice(sourceIdx, 1);
        }

        const existingTarget = sourceOrder.items.find((it) =>
          itemsMatchForMerge(it, movedItem),
        );
        if (existingTarget) {
          existingTarget.qty = (Number(existingTarget.qty) || 0) + qtyToMove;
          existingTarget.sentQty =
            (Number(existingTarget.sentQty) || 0) + movedSentQty;
        } else {
          sourceOrder.items.push(movedItem);
        }

        await sourceOrder.save();

        await OperationalAuditLog.create({
          restaurantId,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          action: "ORDER_ITEM_SHIFTED",
          floorId: sourceSession.floor?._id || sourceSession.floor,
          tableId: sourceSession.primaryTable?._id || sourceSession.primaryTable,
          tableSessionId: sourceSession._id,
          orderId: sourceOrder._id,
          previousValue: { seatNumber: sourceSeat, qty: qtyToMove },
          newValue: { seatNumber: targetSeatNumber, qty: qtyToMove },
        });

        if (io) {
          const floorId = resolveDocumentId(sourceSession.floor);
          io.to(`floor:${floorId}`).emit("order:updated", {
            orderId: sourceOrder._id,
            sessionId: sourceSession._id,
          });
        }

        return sendSuccess(
          {
            sourceOrder: sourceOrder.toObject(),
            targetOrder: null,
            sourceSessionId: String(sourceSession._id),
            targetSessionId: String(sourceSession._id),
          },
          "Item shifted to new seat",
        );
      }

      // CASE 3: Cross-session / cross-table shift (existing session or auto-open available table)
      let targetSession = null;
      let openedNewSession = false;

      if (targetSessionId) {
        targetSession = await TableSession.findOne({
          _id: targetSessionId,
          restaurant: restaurantId,
          isSessionOpen: true,
        })
          .populate("primaryTable", "tableNumber seats floor")
          .populate("linkedTables", "tableNumber seats")
          .populate("floor", "name");

        if (!targetSession) {
          return sendError(
            new Error("Not Found"),
            "Target table session is invalid or closed",
            404,
          );
        }
      } else if (targetTableId) {
        const targetTable = await Table.findOne({
          _id: targetTableId,
          restaurant: restaurantId,
        });
        if (!targetTable) {
          return sendError(
            new Error("Not Found"),
            "Target physical table not found",
            404,
          );
        }

        const openOnTarget = await TableSession.find({
          restaurant: restaurantId,
          isSessionOpen: true,
          $or: [
            { primaryTable: targetTable._id },
            { linkedTables: targetTable._id },
          ],
        }).lean();

        const avail = getTableSeatAvailability(targetTable, openOnTarget);
        if (avail.freeSeats.length < 1) {
          return sendError(
            new Error("No Seats"),
            `Table ${targetTable.tableNumber} has no free seats available`,
            409,
          );
        }

        const chosenSeat =
          targetSeatNumber != null && avail.freeSeats.includes(targetSeatNumber)
            ? targetSeatNumber
            : targetSeatNumber == null
              ? avail.freeSeats[0]
              : null;

        if (chosenSeat == null) {
          return sendError(
            new Error("Seat Unavailable"),
            `Seat ${targetSeatNumber} is not available on Table ${targetTable.tableNumber}. Free seats: ${avail.freeSeats.join(", ")}`,
            409,
          );
        }

        const isShared = openOnTarget.length > 0;
        targetSession = await TableSession.create({
          sessionId: `TS-${uuidv4().split("-")[0].toUpperCase()}-${Date.now().toString().slice(-4)}`,
          restaurant: restaurantId,
          floor: targetTable.floor,
          primaryTable: targetTable._id,
          assignedEmployee: employeeId,
          openedBy: employeeId,
          guestCount: 1,
          ...(isShared
            ? {
                occupiedSeats: [chosenSeat],
                seatAllocations: [
                  { table: targetTable._id, seatNumber: chosenSeat },
                ],
              }
            : {}),
          originalSeatCount: targetTable.seats,
          effectiveSeatCount: targetTable.seats,
          notes: "",
          status: "ACTIVE",
          isSessionOpen: true,
        });
        openedNewSession = true;

        if (targetTable.status !== "Occupied") {
          targetTable.status = "Occupied";
          await targetTable.save();
        }

        await targetSession.populate("primaryTable", "tableNumber seats floor");
        await targetSession.populate("linkedTables", "tableNumber seats");
        await targetSession.populate("floor", "name");
      } else {
        return sendError(
          new Error("Missing Target"),
          "targetSessionId or targetTableId is required",
          400,
        );
      }

      const finalTargetSeat =
        targetSeatNumber != null
          ? targetSeatNumber
          : getSessionOccupiedSeats(targetSession)?.[0] ?? null;

      const seatCheck = validateSeatNumbersForSession(
        [{ seatNumber: finalTargetSeat }],
        targetSession,
      );
      if (!seatCheck.ok) {
        return sendError(new Error("Invalid Seat"), seatCheck.message, 400);
      }

      let targetOrder = await Order.findOne({
        tableSession: targetSession._id,
        restaurantId,
        isActive: { $ne: false },
        status: { $in: ["PENDING", "CONFIRMED"] },
      });

      if (
        targetOrder &&
        (isSeatSettled(targetOrder.paymentSplits, finalTargetSeat, targetOrder) ||
          isSeatReleased(targetOrder.releasedSeats, finalTargetSeat))
      ) {
        return sendError(
          new Error("Seat Settled"),
          "Cannot shift items onto a seat that has already been paid or released",
          400,
        );
      }

      const movedItem = cloneItemForTarget(
        sourceItem,
        qtyToMove,
        movedSentQty,
        finalTargetSeat,
      );

      // Remove/decrement from sourceOrder
      if (qtyToMove < sourceQty) {
        sourceItem.qty = sourceQty - qtyToMove;
        sourceItem.sentQty = Math.max(
          0,
          (Number(sourceItem.sentQty) || 0) - movedSentQty,
        );
      } else {
        sourceOrder.items.splice(sourceIdx, 1);
      }

      if (!targetOrder) {
        const orderNumber = await getNextOrderNumber(restaurantId);
        const invoiceNumber = await getNextInvoiceNumber(restaurantId);
        targetOrder = new Order({
          restaurantId,
          orderNumber,
          originalOrderNumber: orderNumber,
          invoiceNumber,
          originalInvoiceNumber: invoiceNumber,
          isActive: true,
          items: [movedItem],
          subTotal: 0,
          taxTotal: 0,
          serviceChargeTotal: 0,
          discountTotal: 0,
          totalAmount: 0,
          tableSession: targetSession._id,
          table: targetSession.primaryTable?._id || targetSession.primaryTable,
          floor: targetSession.floor?._id || targetSession.floor,
          tableNo: formatSessionTableLabel(targetSession) || "",
          guestCount: targetSession.guestCount ?? 1,
          status: "PENDING",
          paymentStatus: "UNPAID",
          source: sourceOrder.source || "POS",
          processedBy: sourceOrder.processedBy || employeeId,
        });
      } else {
        const existingTarget = targetOrder.items.find((it) =>
          itemsMatchForMerge(it, movedItem),
        );
        if (existingTarget) {
          existingTarget.qty = (Number(existingTarget.qty) || 0) + qtyToMove;
          existingTarget.sentQty =
            (Number(existingTarget.sentQty) || 0) + movedSentQty;
        } else {
          targetOrder.items.push(movedItem);
        }
      }

      // Recalculate both orders
      await recalculateOrderTotals(targetOrder, restaurantId);
      await targetOrder.save();

      if (!targetSession.activeOrders.some((id) => String(id) === String(targetOrder._id))) {
        targetSession.activeOrders.push(targetOrder._id);
        await targetSession.save();
      }

      if (sourceOrder.items.length === 0) {
        sourceOrder.subTotal = 0;
        sourceOrder.taxTotal = 0;
        sourceOrder.discountTotal = 0;
        sourceOrder.totalAmount = 0;
        sourceOrder.taxBreakdown = [];
        sourceOrder.status = "CANCELLED";
        sourceOrder.isActive = false;
        sourceOrder.deletionReason = `All items shifted to order ${targetOrder.orderNumber}`;
      } else {
        await recalculateOrderTotals(sourceOrder, restaurantId);
      }
      await sourceOrder.save();

      await OperationalAuditLog.create({
        restaurantId,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        action: "ORDER_ITEM_SHIFTED",
        floorId: targetSession.floor?._id || targetSession.floor,
        tableId: targetSession.primaryTable?._id || targetSession.primaryTable,
        tableSessionId: targetSession._id,
        orderId: targetOrder._id,
        previousValue: {
          sourceOrderId: sourceOrder._id,
          sourceSessionId: sourceSession._id,
          seatNumber: sourceSeat,
          qty: qtyToMove,
        },
        newValue: {
          targetOrderId: targetOrder._id,
          targetSessionId: targetSession._id,
          seatNumber: finalTargetSeat,
          qty: qtyToMove,
        },
      });

      if (io) {
        const srcFloor = resolveDocumentId(sourceSession.floor);
        const tgtFloor = resolveDocumentId(targetSession.floor);
        io.to(`floor:${srcFloor}`).emit("order:updated", {
          orderId: sourceOrder._id,
          sessionId: sourceSession._id,
        });
        io.to(`floor:${tgtFloor}`).emit("order:updated", {
          orderId: targetOrder._id,
          sessionId: targetSession._id,
        });
        if (openedNewSession) {
          io.to(`floor:${tgtFloor}`).emit("table:occupied", {
            tableId: resolveDocumentId(targetSession.primaryTable),
            sessionId: targetSession._id,
          });
        }
      }

      return sendSuccess(
        {
          sourceOrder: sourceOrder.toObject(),
          targetOrder: targetOrder.toObject(),
          sourceSessionId: String(sourceSession._id),
          targetSessionId: String(targetSession._id),
          openedNewSession,
        },
        "Item shifted to target table/seat successfully",
      );
    } catch (error) {
      logger.error("Failed to shift order item", error);
      return sendError(error, "Failed to shift order item", 500);
    }
  },
  ["ADMIN", "MANAGER", "SERVER", "BARTENDER"],
);
