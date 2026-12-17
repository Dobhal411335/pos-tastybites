import mongoose from "mongoose";

const TableSessionSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
    },
    floor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Floor",
      required: true,
    },
    primaryTable: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Table",
      required: true,
    },
    linkedTables: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Table",
      },
    ],
    assignedEmployee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
    openedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee", // Can also be Admin, but referencing Employee model is standard or we rely on just ObjectId without strict ref check
      required: true,
    },
    openedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    closedAt: {
      type: Date,
    },
    status: {
      type: String,
      enum: ["ACTIVE", "PAYMENT_PENDING", "COMPLETED", "RELEASED"],
      default: "ACTIVE",
    },
    isSessionOpen: {
      type: Boolean,
      default: true,
      index: true,
    },
    guestCount: {
      type: Number,
      default: 1,
    },
    /** 1-based physical seat numbers claimed on primaryTable (for shared-table seating). */
    occupiedSeats: {
      type: [Number],
      default: undefined,
    },
    /** Optional per-table seat claims (e.g. overflow seat on a linked table). */
    seatAllocations: [
      {
        table: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Table",
        },
        seatNumber: {
          type: Number,
        },
      },
    ],
    effectiveSeatCount: {
      type: Number,
      default: 0,
    },
    originalSeatCount: {
      type: Number,
      default: 0,
    },
    activeOrders: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Order",
      }
    ],
    transferHistory: [
      {
        fromTable: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Table",
        },
        toTable: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Table",
        },
        transferredBy: {
          type: mongoose.Schema.Types.ObjectId,
        },
        transferredAt: {
          type: Date,
          default: Date.now,
        },
      }
    ],
    notes: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true }
);

// Allow multiple open sessions on the same physical table when sharing seats.
// Seat overlap is enforced at the application layer in /api/sales/sessions.
TableSessionSchema.index({ primaryTable: 1, isSessionOpen: 1 });
TableSessionSchema.index({ linkedTables: 1, isSessionOpen: 1 });
TableSessionSchema.index({ restaurant: 1, floor: 1, isSessionOpen: 1 });

if (
  mongoose.models.TableSession &&
  (!mongoose.models.TableSession.schema.path("linkedTables") ||
    !mongoose.models.TableSession.schema.path("occupiedSeats"))
) {
  delete mongoose.models.TableSession;
}

const TableSessionModel =
  mongoose.models.TableSession || mongoose.model("TableSession", TableSessionSchema);

let sharedIndexEnsured = false;
export async function ensureSharedTableSessionIndex() {
  if (sharedIndexEnsured) return;
  try {
    const indexes = await TableSessionModel.collection.indexes();
    const legacyUnique = indexes.find(
      (idx) =>
        idx.name === "primaryTable_1_isSessionOpen_1" && idx.unique === true,
    );
    if (legacyUnique) {
      await TableSessionModel.collection.dropIndex("primaryTable_1_isSessionOpen_1");
      await TableSessionModel.collection.createIndex({
        primaryTable: 1,
        isSessionOpen: 1,
      });
    }
    sharedIndexEnsured = true;
  } catch {
    // Ignore if collection does not exist yet
  }
}

export default TableSessionModel;
