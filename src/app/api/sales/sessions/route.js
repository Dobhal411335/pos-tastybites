import { withAuth } from "@/utils/auth";
import TableSession, {
  ensureSharedTableSessionIndex,
} from "@/models/floor/TableSession";
import Table from "@/models/floor/Table";
import Order from "@/models/Order";
import Employee from "@/models/employee/Employee";
import OperationalAuditLog from "@/models/OperationalAuditLog";
import { resolveOperationalActor } from "@/lib/orders/resolveOperationalActor";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { v4 as uuidv4 } from "uuid";
import { createNotification } from "@/lib/notifications/notificationService";
import { isSalesAdminRole } from "@/utils/roles";
import { joinTableNumbers, resolveDocumentId } from "@/utils/orderDisplay";
import { todayBusinessDate, businessDateBounds } from "@/lib/eod/eodHelpers";
import {
  applyLinkedTablesToSession,
  collectSessionTableIds,
  decorateSessionWithTableNumbers,
  findOpenSessionForTable,
  freeSessionTables,
  SessionTableError,
  sumSeatsForTableIds,
  syncSessionOrderTableLabels,
} from "@/lib/orders/sessionTables";

import { getSocketServer } from "@/lib/socketServer";
import {
  formatSeatLabel,
  getTableSeatAvailability,
  isSeatReleased,
  isSeatSettled,
  normalizeSeatNumber,
  seatsAboveGuestCount,
} from "@/lib/orders/seatHelpers";

/** Emit to floor room and restaurant room (same pattern as print jobs). */
function emitFloorTableEvent(eventName, restaurantId, floorId, payload) {
  const io = getSocketServer();
  if (!io) {
    logger.warn(`Socket emit skipped (${eventName}): io not attached`);
    return;
  }
  const floor = resolveDocumentId(floorId);
  const restaurant = resolveDocumentId(restaurantId);
  if (floor) {
    io.to(`floor:${floor}`).emit(eventName, payload);
  }
  if (restaurant) {
    io.to(`restaurant:${restaurant}`).emit(eventName, payload);
  }
}

// GET - List active sessions for a floor, or get a specific session
export const GET = withAuth(async (request) => {
  try {
    const { searchParams } = new URL(request.url);
    const floorId = searchParams.get("floorId");
    const sessionId = searchParams.get("sessionId");
    const status = searchParams.get("status") || "ACTIVE,PAYMENT_PENDING";

    const query = { restaurant: request.restaurant };

    if (sessionId) {
      query._id = sessionId;
    } else {
      if (floorId) query.floor = floorId;
      if (status) {
        query.status = { $in: status.split(",") };
      }
    }

    const sessions = await TableSession.find(query)
      .populate("primaryTable", "tableNumber shape seats")
      .populate("linkedTables", "tableNumber seats")
      .populate("floor", "name")
      .populate("assignedEmployee", "firstName lastName name")
      .populate("openedBy", "firstName lastName name")
      .lean();

    if (sessionId && sessions.length === 0) {
      return sendError(new Error("Not Found"), "Session not found", 404);
    }

    const withFloorId = sessions.map(decorateSessionWithTableNumbers);

    return sendSuccess(
      sessionId ? withFloorId[0] : withFloorId,
      "Sessions retrieved successfully",
    );
  } catch (error) {
    logger.error("Failed to retrieve sessions", error);
    return sendError(error, "Failed to retrieve sessions", 500);
  }
}, ["ADMIN", "MANAGER", "SERVER", "BARTENDER"]);

// POST - Create/Open a Table Session
export const POST = withAuth(async (request) => {
  try {
    const data = await request.json();
    const {
      tableId,
      guestCount,
      notes,
      linkedTableIds,
      allowSharedTable,
      selectedSeats,
    } = data;

    if (!tableId) {
      return sendError(new Error("Missing fields"), "tableId is required", 400);
    }

    await ensureSharedTableSessionIndex();

    const table = await Table.findOne({ _id: tableId, restaurant: request.restaurant });
    if (!table) {
      return sendError(new Error("Not Found"), "Physical table not found", 404);
    }

    const openSessions = await TableSession.find({
      restaurant: request.restaurant,
      isSessionOpen: true,
      $or: [{ primaryTable: tableId }, { linkedTables: tableId }],
    }).lean();

    if (openSessions.length > 0 && !allowSharedTable) {
      return sendError(
        new Error("Table Unavailable"),
        "This table is already part of an open session. Please refresh your floor plan.",
        409,
      );
    }

    let assignedOccupiedSeats;
    let assignedSeatAllocations;
    let effectiveGuestCount = Math.max(1, Math.floor(Number(guestCount) || 1));

    if (openSessions.length > 0 && allowSharedTable) {
      if (Array.isArray(linkedTableIds) && linkedTableIds.length > 0) {
        return sendError(
          new Error("Invalid Request"),
          "Cannot combine tables when seating on a shared table's empty seats",
          400,
        );
      }
      const avail = getTableSeatAvailability(table, openSessions);
      const freeSet = new Set(avail.freeSeats);

      if (Array.isArray(selectedSeats) && selectedSeats.length > 0) {
        const cleaned = [
          ...new Set(
            selectedSeats
              .map((s) => normalizeSeatNumber(s))
              .filter((s) => s != null),
          ),
        ].sort((a, b) => a - b);

        if (cleaned.length === 0 || cleaned.some((s) => !freeSet.has(s))) {
          return sendError(
            new Error("Seats Unavailable"),
            `Selected seat(s) are not available. Free seats: ${avail.freeSeats.join(", ") || "None"}`,
            409,
          );
        }
        assignedOccupiedSeats = cleaned;
      } else {
        if (avail.freeSeats.length < effectiveGuestCount) {
          return sendError(
            new Error("Seats Unavailable"),
            `Only ${avail.freeSeats.length} empty seat(s) left on Table ${table.tableNumber}.`,
            409,
          );
        }
        assignedOccupiedSeats = avail.freeSeats.slice(0, effectiveGuestCount);
      }

      effectiveGuestCount = assignedOccupiedSeats.length;
      assignedSeatAllocations = assignedOccupiedSeats.map((s) => ({
        table: table._id,
        seatNumber: s,
      }));
    }

    let session;
    try {
      session = await TableSession.create({
        sessionId: `TS-${uuidv4().split('-')[0].toUpperCase()}-${Date.now().toString().slice(-4)}`,
        restaurant: request.restaurant,
        floor: table.floor,
        primaryTable: table._id,
        assignedEmployee: request.user.id,
        openedBy: request.user.id,
        guestCount: effectiveGuestCount,
        ...(assignedOccupiedSeats ? { occupiedSeats: assignedOccupiedSeats } : {}),
        ...(assignedSeatAllocations ? { seatAllocations: assignedSeatAllocations } : {}),
        originalSeatCount: table.seats,
        effectiveSeatCount: table.seats,
        notes: notes || "",
        status: "ACTIVE",
        isSessionOpen: true,
      });
    } catch (dbError) {
      // 11000 is the duplicate key error code in MongoDB
      if (dbError.code === 11000) {
        return sendError(
          new Error("Table Unavailable"),
          "This table was just taken by another employee. Please refresh your floor plan.",
          409 // Conflict
        );
      }
      throw dbError; // re-throw if it's another error
    }

    // Optionally sync the physical table status for legacy reasons
    if (table.status !== "Occupied") {
      table.status = "Occupied";
      await table.save();
    }

    if (Array.isArray(linkedTableIds) && linkedTableIds.length > 0) {
      try {
        await applyLinkedTablesToSession({
          session,
          linkedTableIds,
          restaurantId: request.restaurant,
          actorId: request.user.id,
          mergeGuestCount: false,
        });
        session.guestCount = guestCount || 1;
        session.effectiveSeatCount = await sumSeatsForTableIds(
          collectSessionTableIds(session),
        );
        await session.save();
      } catch (linkError) {
        await freeSessionTables(session);
        session.status = "RELEASED";
        session.isSessionOpen = false;
        session.closedAt = new Date();
        await session.save();
        if (linkError instanceof SessionTableError) {
          return sendError(linkError, linkError.message, linkError.statusCode);
        }
        throw linkError;
      }
    }

    logger.info(`Table session ${session.sessionId} opened for table ${table.tableNumber} by ${request.user.id}`);

    // Populate the newly created session
    const populatedSession = await TableSession.findById(session._id)
      .populate("primaryTable", "tableNumber shape seats")
      .populate("linkedTables", "tableNumber seats")
      .lean();

    // Audit Log
    const actor = await resolveOperationalActor(request);
    await OperationalAuditLog.create({
      restaurantId: request.restaurant,
      actorId: actor.actorId,
      actorType: actor.actorType,
      actorName: actor.actorName,
      action: assignedOccupiedSeats ? 'SHARED_SEAT_SESSION_OPENED' : 'TABLE_ASSIGNED',
      floorId: table.floor,
      tableId: table._id,
      tableSessionId: session._id,
      newValue: {
        guestCount: effectiveGuestCount,
        occupiedSeats: assignedOccupiedSeats || null,
        linkedTableIds: collectSessionTableIds(session),
      }
    });

    const assignedLabel =
      populatedSession
        ? joinTableNumbers([
            populatedSession.primaryTable?.tableNumber,
            ...(populatedSession.linkedTables || []).map((t) => t.tableNumber),
          ])
        : table.tableNumber;

    emitFloorTableEvent(
      "table:assigned",
      request.restaurant,
      table.floor,
      {
        sessionId: session._id,
        tableId: table._id,
        tableIds: collectSessionTableIds(session),
      },
    );

    await createNotification({
      restaurantId: request.restaurant,
      type: "TABLE_ASSIGNED",
      title: "Table Assigned",
      message: `Table ${assignedLabel} opened${guestCount ? ` • ${guestCount} guests` : ""}`,
      tableId: table._id,
      tableSessionId: session._id,
      employeeId: request.user.id,
      floorId: table.floor,
      priority: "normal",
      metadata: {
        tableNo: assignedLabel,
        guestCount: guestCount || 1,
      },
    });

    return sendSuccess(populatedSession, "Table session opened successfully", 201);
  } catch (error) {
    logger.error("Failed to open table session", error);
    return sendError(error, "Failed to open table session", 500);
  }
}, ["ADMIN", "MANAGER", "SERVER", "BARTENDER"]);

// PUT - Update or Release Session
export const PUT = withAuth(async (request) => {
  try {
    const data = await request.json();
    const { sessionId, action, guestCount, notes, newEmployeeId, effectiveSeatCount, adminOverride, releaseReason, linkedTableIds } = data;

    if (action === "RELEASE_PRIOR_DAY") {
      const todayStr = todayBusinessDate();
      const { start: todayStart } = businessDateBounds(todayStr);

      const staleSessions = await TableSession.find({
        restaurant: request.restaurant,
        isSessionOpen: true,
        openedAt: { $lt: todayStart },
      });

      let releasedCount = 0;
      for (const session of staleSessions) {
        session.status = "RELEASED";
        session.isSessionOpen = false;
        session.closedAt = new Date();
        session.notes = session.notes
          ? `${session.notes} | Released next-day carryover`
          : "Released next-day carryover";
        await session.save();

        const releasedIds = await freeSessionTables(session);
        releasedCount++;

        emitFloorTableEvent("table:released", request.restaurant, session.floor, {
          sessionId: session._id,
          tableId: session.primaryTable,
          tableIds: releasedIds,
        });
      }

      return sendSuccess(
        { releasedCount },
        `Successfully released ${releasedCount} prior day table session${releasedCount === 1 ? "" : "s"}`
      );
    }

    if (!sessionId) {
      return sendError(new Error("Missing ID"), "sessionId is required", 400);
    }

    const session = await TableSession.findOne({ _id: sessionId, restaurant: request.restaurant });
    if (!session) {
      return sendError(new Error("Not Found"), "Session not found", 404);
    }

    const actor = await resolveOperationalActor(request);

    if (action === "UPDATE_GUESTS") {
      if (guestCount === undefined || guestCount === null || guestCount === "") {
        return sendError(new Error("Missing field"), "guestCount is required", 400);
      }
      const nextGuests = Number(guestCount);
      if (!Number.isFinite(nextGuests) || nextGuests < 1) {
        return sendError(new Error("Invalid"), "guestCount must be a positive number", 400);
      }

      const flooredGuests = Math.floor(nextGuests);

      // Block decreasing guests if active order has items on seats above new count
      const activeOrder = await Order.findOne({
        restaurantId: request.restaurant,
        isActive: { $ne: false },
        $or: [
          { _id: { $in: session.activeOrders || [] } },
          { tableSession: session._id },
        ],
        status: { $in: ["PENDING", "CONFIRMED"] },
      }).select("items guestCount");

      if (activeOrder?.items?.length) {
        const blockedSeats = seatsAboveGuestCount(activeOrder.items, flooredGuests);
        if (blockedSeats.length > 0) {
          return sendError(
            new Error("Seat Items Exist"),
            `Cannot reduce guests to ${flooredGuests}: items exist on ${blockedSeats
              .map((s) => `Seat ${s}`)
              .join(", ")}. Move or remove those items first.`,
            400,
          );
        }
      }

      session.guestCount = flooredGuests;
      if (notes !== undefined) session.notes = notes;

      await session.save();

      if (activeOrder) {
        activeOrder.guestCount = flooredGuests;
        await activeOrder.save();
      }

      logger.info(`Session ${session.sessionId} updated guests to ${session.guestCount}`);
      
      // Audit Log
      await OperationalAuditLog.create({
        restaurantId: request.restaurant,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        action: 'GUEST_COUNT_CHANGED',
        floorId: session.floor,
        tableId: session.primaryTable,
        tableSessionId: session._id,
        newValue: { guestCount: session.guestCount }
      });

      emitFloorTableEvent("table:updated", request.restaurant, session.floor, {
        sessionId: session._id,
        guestCount: session.guestCount,
      });
      
      return sendSuccess(session, "Session updated successfully");
    }

    if (action === "RELEASE") {
      if (!session.isSessionOpen) {
        return sendError(new Error("Already Closed"), "This session is already released", 400);
      }

      // Backend verification: Do not silently release an unpaid active order
      const unpaidOrdersCount = await Order.countDocuments({
        restaurantId: request.restaurant,
        isActive: { $ne: false },
        $or: [
          { _id: { $in: session.activeOrders } },
          { tableSession: session._id },
        ],
        paymentStatus: { $ne: "PAID" },
        status: { $nin: ["CANCELLED", "WAIVED", "PAID"] },
      });

      if (unpaidOrdersCount > 0) {
        if (adminOverride && (isSalesAdminRole(request.role || request.user?.role) || request.role === "Manager" || request.user?.role === "Manager")) {
          logger.info(`Admin ${request.user.id} forced release of session ${session.sessionId} with unpaid orders. Reason: ${releaseReason}`);
          session.notes = session.notes ? session.notes + ` | Admin Override Release: ${releaseReason}` : `Admin Override Release: ${releaseReason}`;
        } else {
          return sendError(new Error("Unpaid Orders Exist"), "Cannot release table with unpaid active orders", 400);
        }
      }

      session.status = "RELEASED";
      session.isSessionOpen = false; // RELEASES THE DATABASE LOCK
      session.closedAt = new Date();
      await session.save();

      const releasedIds = await freeSessionTables(session);

      logger.info(`Session ${session.sessionId} released by ${request.user.id}`);
      
      // Audit Log for Release
      await OperationalAuditLog.create({
        restaurantId: request.restaurant,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        action: 'TABLE_RELEASED',
        floorId: session.floor,
        tableId: session.primaryTable,
        tableSessionId: session._id
      });

      // Audit Log if Admin Override was used
      if (adminOverride && unpaidOrdersCount > 0) {
        await OperationalAuditLog.create({
          restaurantId: request.restaurant,
          actorId: actor.actorId,
          actorType: actor.actorType,
          actorName: actor.actorName,
          action: 'ADMIN_OVERRIDE',
          floorId: session.floor,
          tableId: session.primaryTable,
          tableSessionId: session._id,
          reason: releaseReason
        });
      }
      
      emitFloorTableEvent("table:released", request.restaurant, session.floor, {
        sessionId: session._id,
        tableId: session.primaryTable,
        tableIds: releasedIds,
      });

      const releasedTables = await Table.find({ _id: { $in: releasedIds } }).select("tableNumber").lean();
      const releasedLabel = joinTableNumbers(releasedTables.map((t) => t.tableNumber));
      await createNotification({
        restaurantId: request.restaurant,
        type: "TABLE_RELEASED",
        title: "Table Released",
        message: `Table ${releasedLabel || ""} was released`,
        tableId: session.primaryTable,
        tableSessionId: session._id,
        employeeId: request.user.id,
        floorId: session.floor,
        priority: "low",
        metadata: { tableNo: releasedLabel || null },
      });

      return sendSuccess(session, "Table released successfully");
    }

    if (action === "PAYMENT_PENDING") {
      session.status = "PAYMENT_PENDING";
      await session.save();
      
      emitFloorTableEvent("table:updated", request.restaurant, session.floor, {
        sessionId: session._id,
        status: "PAYMENT_PENDING",
      });
      
      return sendSuccess(session, "Session status updated to payment pending");
    }

    if (action === "TRANSFER") {
      if (!newEmployeeId) return sendError(new Error("Missing ID"), "newEmployeeId is required for transfer", 400);

      const targetEmployee = await Employee.findOne({
        _id: newEmployeeId,
        restaurant: request.restaurant,
        isActive: true,
        status: { $in: ["Active", "Approved"] },
      })
        .select("_id")
        .lean();

      if (!targetEmployee) {
        return sendError(new Error("Not Found"), "Target employee not found in this restaurant", 404);
      }

      const previousEmployeeId = session.assignedEmployee;
      session.transferHistory.push({
        fromTable: session.primaryTable,
        toTable: session.primaryTable,
        transferredBy: request.user.id,
        transferredAt: new Date()
      });
      // Reassign who can serve the table AND transfer order/tip credit (Order.processedBy) to the new employee.
      session.assignedEmployee = newEmployeeId;
      await session.save();

      const activeOrderIds = Array.isArray(session.activeOrders)
        ? session.activeOrders.filter(Boolean)
        : [];
      const orderTransferFilter = {
        restaurantId: request.restaurant,
        status: { $ne: "CANCELLED" },
        $or: [
          { tableSession: session._id },
          ...(activeOrderIds.length > 0 ? [{ _id: { $in: activeOrderIds } }] : []),
        ],
      };
      const transferOrdersResult = await Order.updateMany(orderTransferFilter, {
        $set: { processedBy: newEmployeeId },
      });
      const transferredOrdersCount = transferOrdersResult?.modifiedCount || 0;

      logger.info(
        `Session ${session.sessionId} transferred to ${newEmployeeId} (${transferredOrdersCount} order(s) updated)`,
      );
      
      // Audit Log
      await OperationalAuditLog.create({
        restaurantId: request.restaurant,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        action: 'TABLE_TRANSFERRED',
        floorId: session.floor,
        tableId: session.primaryTable,
        tableSessionId: session._id,
        newValue: { newEmployeeId, previousEmployeeId, transferredOrdersCount }
      });

      emitFloorTableEvent(
        "table:transferred",
        request.restaurant,
        session.floor,
        { sessionId: session._id, newEmployeeId },
      );

      const transferredTable = await Table.findById(session.primaryTable).select("tableNumber").lean();
      await createNotification({
        restaurantId: request.restaurant,
        type: "TABLE_TRANSFERRED",
        title: "Table Transferred",
        message: `Table ${transferredTable?.tableNumber || ""} was reassigned`,
        tableId: session.primaryTable,
        tableSessionId: session._id,
        employeeId: request.user.id,
        floorId: session.floor,
        priority: "normal",
        metadata: {
          tableNo: transferredTable?.tableNumber || null,
          newEmployeeId,
        },
      });

      return sendSuccess(session, "Session transferred successfully");
    }

    if (action === "RECONFIGURE") {
      const primaryId = resolveDocumentId(session.primaryTable);
      const requestedLinked = Array.isArray(linkedTableIds)
        ? [...new Set(linkedTableIds.map(resolveDocumentId).filter((id) => id && id !== primaryId))]
        : null;

      if (requestedLinked) {
        try {
          await applyLinkedTablesToSession({
            session,
            linkedTableIds: requestedLinked,
            restaurantId: request.restaurant,
            actorId: request.user.id,
            mergeGuestCount: true,
          });
        } catch (linkError) {
          if (linkError instanceof SessionTableError) {
            return sendError(linkError, linkError.message, linkError.statusCode);
          }
          throw linkError;
        }
      }

      const combinedSeats = await sumSeatsForTableIds(collectSessionTableIds(session));
      const nextSeatCount =
        effectiveSeatCount === undefined || effectiveSeatCount === null || effectiveSeatCount === ""
          ? combinedSeats
          : Number(effectiveSeatCount);
      if (!Number.isFinite(nextSeatCount) || nextSeatCount < 1) {
        return sendError(new Error("Missing field"), "effectiveSeatCount is required", 400);
      }

      session.effectiveSeatCount = nextSeatCount;
      await session.save();

      const combinedTableNo = await syncSessionOrderTableLabels(session);
      logger.info(`Session ${session.sessionId} reconfigured to ${nextSeatCount} seats tables=${combinedTableNo || ""}`);

      await OperationalAuditLog.create({
        restaurantId: request.restaurant,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        action: 'TABLE_RECONFIGURED',
        floorId: session.floor,
        tableId: session.primaryTable,
        tableSessionId: session._id,
        newValue: {
          effectiveSeatCount: nextSeatCount,
          linkedTableIds: collectSessionTableIds(session),
        }
      });

      emitFloorTableEvent("table:updated", request.restaurant, session.floor, {
        sessionId: session._id,
        effectiveSeatCount: nextSeatCount,
        linkedTableIds: (session.linkedTables || []).map((id) => String(id)),
      });

      return sendSuccess(session, "Table reconfigured successfully");
    }

    if (action === "RELEASE_SEAT") {
      const orderId = data.orderId;
      const seatRaw = data.seatNumber;
      const seatsRawArray = Array.isArray(data.seatNumbers)
        ? data.seatNumbers
        : null;
      if (!orderId) {
        return sendError(new Error("Missing ID"), "orderId is required", 400);
      }

      const targets = seatsRawArray && seatsRawArray.length > 0
        ? [
            ...new Set(
              seatsRawArray.map((s) =>
                s === "table" || s === "" || s === undefined || s === null
                  ? null
                  : normalizeSeatNumber(s),
              ),
            ),
          ]
        : [
            seatRaw === "table" ||
            seatRaw === "" ||
            seatRaw === undefined ||
            seatRaw === null
              ? null
              : normalizeSeatNumber(seatRaw),
          ];

      const order = await Order.findOne({
        _id: orderId,
        restaurantId: request.restaurant,
        isActive: { $ne: false },
        $or: [
          { tableSession: session._id },
          { _id: { $in: session.activeOrders || [] } },
        ],
      });
      if (!order) {
        return sendError(
          new Error("Not Found"),
          "Order not found for this table session",
          404,
        );
      }

      for (const seatTarget of targets) {
        if (!isSeatSettled(order.paymentSplits, seatTarget, order)) {
          return sendError(
            new Error("Unpaid Seat"),
            `${formatSeatLabel(seatTarget)} must be paid before it can be released`,
            400,
          );
        }
      }

      const next = Array.isArray(order.releasedSeats)
        ? [...order.releasedSeats]
        : [];
      const newlyReleased = [];
      for (const seatTarget of targets) {
        if (!isSeatReleased(next, seatTarget)) {
          next.push(seatTarget);
          newlyReleased.push(seatTarget);
        }
      }

      const labelText =
        targets.length > 1
          ? targets.map((s) => formatSeatLabel(s)).join(", ")
          : formatSeatLabel(targets[0]);

      if (newlyReleased.length === 0) {
        return sendSuccess(
          {
            orderId: order._id,
            seatNumber: targets[0],
            seatNumbers: targets,
            releasedSeats: order.releasedSeats,
            alreadyReleased: true,
          },
          `${labelText} ${targets.length > 1 ? "are" : "is"} already released`,
        );
      }

      order.releasedSeats = next;
      await order.save();

      logger.info(
        `Seat(s) ${targets.map((s) => (s == null ? "table" : s)).join(",")} released on order ${order.orderNumber} by ${request.user.id}`,
      );

      emitFloorTableEvent("table:updated", request.restaurant, session.floor, {
        sessionId: session._id,
        orderId: order._id,
        releasedSeat: targets[0] == null ? "table" : targets[0],
        releasedSeats: targets.map((s) => (s == null ? "table" : s)),
      });

      const io = getSocketServer();
      if (io) {
        io.to(`restaurant:${request.restaurant}`).emit("order:updated", {
          orderId: order._id,
        });
      }

      return sendSuccess(
        {
          orderId: order._id,
          seatNumber: targets[0],
          seatNumbers: targets,
          releasedSeats: order.releasedSeats,
        },
        `${labelText} released`,
      );
    }

    if (action === "MOVE_TABLE") {
      if (!session.isSessionOpen) {
        return sendError(
          new Error("Already Closed"),
          "Cannot move a closed or already released table session",
          400,
        );
      }

      const targetTableId = resolveDocumentId(data.targetTableId);
      if (!targetTableId) {
        return sendError(
          new Error("Missing field"),
          "targetTableId is required for MOVE_TABLE",
          400,
        );
      }

      const sourcePrimaryId = resolveDocumentId(session.primaryTable);
      if (String(targetTableId) === String(sourcePrimaryId)) {
        return sendError(
          new Error("Same Table"),
          "Select a different table to move this order",
          400,
        );
      }

      await ensureSharedTableSessionIndex();

      const targetTable = await Table.findOne({
        _id: targetTableId,
        restaurant: request.restaurant,
      });
      if (!targetTable) {
        return sendError(
          new Error("Not Found"),
          "Target table not found",
          404,
        );
      }

      const openOnTarget = await TableSession.find({
        restaurant: request.restaurant,
        isSessionOpen: true,
        _id: { $ne: session._id },
        $or: [
          { primaryTable: targetTable._id },
          { linkedTables: targetTable._id },
        ],
      }).lean();

      const orders = await Order.find({
        restaurantId: request.restaurant,
        isActive: { $ne: false },
        $or: [
          { _id: { $in: session.activeOrders || [] } },
          { tableSession: session._id },
        ],
        status: { $nin: ["CANCELLED", "WAIVED"] },
      });

      const seatSet = new Set();
      if (Array.isArray(session.occupiedSeats)) {
        for (const s of session.occupiedSeats) {
          const n = normalizeSeatNumber(s);
          if (n != null) seatSet.add(n);
        }
      }
      for (const ord of orders) {
        for (const it of ord.items || []) {
          const n = normalizeSeatNumber(it?.seatNumber);
          if (n != null) seatSet.add(n);
        }
      }
      const sourceSeats = [...seatSet].sort((a, b) => a - b);

      const avail = getTableSeatAvailability(targetTable, openOnTarget);
      const isSharedTarget = openOnTarget.length > 0;
      const requiredSeatCount = Math.max(
        sourceSeats.length,
        Number(session.guestCount) || 1,
      );

      if (isSharedTarget) {
        if (avail.freeSeats.length < Math.max(1, sourceSeats.length || 1)) {
          return sendError(
            new Error("Not Enough Seats"),
            `Table ${targetTable.tableNumber} only has ${avail.freeSeats.length} free seat(s), which is not enough for this order`,
            409,
          );
        }
      } else if (
        String(targetTable.status || "").toLowerCase() === "reserved" &&
        avail.freeSeats.length === 0
      ) {
        return sendError(
          new Error("Table Reserved"),
          `Table ${targetTable.tableNumber} is reserved with no free seats`,
          409,
        );
      }

      const seatMap = new Map();
      let seatRemapped = false;
      let nextOccupiedSeats = undefined;
      let nextSeatAllocations = undefined;

      if (isSharedTarget) {
        const remainingFree = [...avail.freeSeats].sort((a, b) => a - b);
        const takeFree = (preferred) => {
          const exactIdx = remainingFree.indexOf(preferred);
          if (exactIdx !== -1) {
            return remainingFree.splice(exactIdx, 1)[0];
          }
          return remainingFree.shift();
        };

        const mappedSeats = [];
        const seatsToMap =
          sourceSeats.length > 0
            ? sourceSeats
            : Array.from(
                { length: Math.min(requiredSeatCount, remainingFree.length) },
                (_, i) => i + 1,
              );

        for (const s of seatsToMap) {
          if (remainingFree.length === 0) break;
          const mapped = takeFree(s);
          seatMap.set(s, mapped);
          if (mapped !== s) seatRemapped = true;
          mappedSeats.push(mapped);
        }
        nextOccupiedSeats = [...new Set(mappedSeats)].sort((a, b) => a - b);
        nextSeatAllocations = nextOccupiedSeats.map((s) => ({
          table: targetTable._id,
          seatNumber: s,
        }));
      } else if (Array.isArray(session.occupiedSeats) && session.occupiedSeats.length > 0) {
        nextOccupiedSeats = [...session.occupiedSeats]
          .map((s) => normalizeSeatNumber(s))
          .filter((s) => s != null)
          .sort((a, b) => a - b);
        nextSeatAllocations = nextOccupiedSeats.map((s) => ({
          table: targetTable._id,
          seatNumber: s,
        }));
      }

      const targetEffectiveSeats = isSharedTarget
        ? Math.max(Number(targetTable.seats) || 1, ...(nextOccupiedSeats || [1]))
        : Math.max(
            Number(targetTable.seats) || 1,
            Number(session.guestCount) || 1,
            ...(sourceSeats.length ? sourceSeats : [1]),
          );

      const oldTableIds = collectSessionTableIds(session);
      const oldPrimaryTable = session.primaryTable;
      const oldFloor = session.floor;
      const previousActiveOrders = orders.map((o) => o._id);

      // Release old session and free old physical table(s)
      session.status = "RELEASED";
      session.isSessionOpen = false;
      session.closedAt = new Date();
      session.notes = session.notes
        ? `${session.notes} | Moved to Table ${targetTable.tableNumber}`
        : `Moved to Table ${targetTable.tableNumber}`;
      await session.save();

      const releasedIds = await freeSessionTables(session);

      // Create new session on target table preserving seats and order links
      const newSession = await TableSession.create({
        sessionId: `TS-${uuidv4().split("-")[0].toUpperCase()}-${Date.now().toString().slice(-4)}`,
        restaurant: request.restaurant,
        floor: targetTable.floor,
        primaryTable: targetTable._id,
        assignedEmployee: session.assignedEmployee,
        openedBy: session.openedBy || request.user.id,
        guestCount: Math.max(
          1,
          Number(session.guestCount) || sourceSeats.length || 1,
        ),
        ...(nextOccupiedSeats ? { occupiedSeats: nextOccupiedSeats } : {}),
        ...(nextSeatAllocations ? { seatAllocations: nextSeatAllocations } : {}),
        originalSeatCount: targetTable.seats,
        effectiveSeatCount: targetEffectiveSeats,
        activeOrders: previousActiveOrders,
        transferHistory: [
          ...(Array.isArray(session.transferHistory)
            ? session.transferHistory
            : []),
          {
            fromTable: oldPrimaryTable,
            toTable: targetTable._id,
            transferredBy: request.user.id,
            transferredAt: new Date(),
          },
        ],
        notes: "",
        status: "ACTIVE",
        isSessionOpen: true,
      });

      if (targetTable.status !== "Occupied") {
        targetTable.status = "Occupied";
        await targetTable.save();
      }

      // Move all active orders to the new session preserving seatNumber per item
      for (const ord of orders) {
        ord.tableSession = newSession._id;
        ord.table = targetTable._id;
        ord.tableNo = targetTable.tableNumber;
        ord.floor = targetTable.floor;
        if (seatRemapped && Array.isArray(ord.items)) {
          for (const it of ord.items) {
            const sn = normalizeSeatNumber(it?.seatNumber);
            if (sn != null && seatMap.has(sn)) {
              it.seatNumber = seatMap.get(sn);
            }
          }
          if (Array.isArray(ord.releasedSeats)) {
            ord.releasedSeats = ord.releasedSeats.map((rs) => {
              const sn = normalizeSeatNumber(rs);
              return sn != null && seatMap.has(sn) ? seatMap.get(sn) : rs;
            });
          }
        }
        await ord.save();
      }

      await OperationalAuditLog.create({
        restaurantId: request.restaurant,
        actorId: actor.actorId,
        actorType: actor.actorType,
        actorName: actor.actorName,
        action: "TABLE_TRANSFERRED",
        floorId: targetTable.floor,
        tableId: targetTable._id,
        tableSessionId: newSession._id,
        previousValue: {
          sourceSessionId: session._id,
          sourceTableIds: oldTableIds,
        },
        newValue: {
          targetSessionId: newSession._id,
          targetTableId: targetTable._id,
          targetTableNumber: targetTable.tableNumber,
          movedOrdersCount: orders.length,
          seatRemapped,
        },
      });

      emitFloorTableEvent("table:released", request.restaurant, oldFloor, {
        sessionId: session._id,
        tableId: oldPrimaryTable,
        tableIds: releasedIds,
      });
      emitFloorTableEvent("table:assigned", request.restaurant, targetTable.floor, {
        sessionId: newSession._id,
        tableId: targetTable._id,
        tableIds: [String(targetTable._id)],
      });
      const io = getSocketServer();
      if (io) {
        for (const ord of orders) {
          io.to(`floor:${resolveDocumentId(targetTable.floor)}`).emit(
            "order:updated",
            { orderId: ord._id, sessionId: newSession._id },
          );
          io.to(`restaurant:${request.restaurant}`).emit("order:updated", {
            orderId: ord._id,
            sessionId: newSession._id,
          });
        }
      }

      return sendSuccess(
        {
          sourceSessionId: String(session._id),
          targetSessionId: String(newSession._id),
          targetTableId: String(targetTable._id),
          targetTableNumber: targetTable.tableNumber,
          movedOrdersCount: orders.length,
          seatRemapped,
          seatMap: Object.fromEntries(seatMap),
        },
        `Order moved to Table ${targetTable.tableNumber}`,
      );
    }

    return sendError(new Error("Invalid Action"), "Valid actions are UPDATE_GUESTS, PAYMENT_PENDING, RELEASE, TRANSFER, RECONFIGURE, RELEASE_SEAT, MOVE_TABLE", 400);
  } catch (error) {
    logger.error("Failed to update table session", error);
    return sendError(error, "Failed to update table session", 500);
  }
}, ["ADMIN", "MANAGER", "SERVER", "BARTENDER"]);
