import mongoose from "mongoose";

const PrintJobSchema = new mongoose.Schema(
  {
    restaurantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
      index: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: false,
      default: null,
      index: true,
    },
    printType: {
      type: String,
      enum: ["RECEIPT", "KOT", "BAR_RECEIPT", "STAFF_PERFORMANCE", "GIFT_CARD_RECEIPT"],
      required: true,
    },
    printerTarget: {
      type: String,
      enum: ["RECEIPT", "KITCHEN", "COUNTER"],
      required: true,
    },
    /** Optional resolved PrinterConfig at job creation */
    printerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PrinterConfig",
      default: null,
    },
    status: {
      type: String,
      enum: ["QUEUED", "PRINTING", "PRINTED", "FAILED", "CANCELLED"],
      default: "QUEUED",
      index: true,
    },
    attemptCount: {
      type: Number,
      default: 0,
    },
    startedAt: { type: Date },
    printedAt: { type: Date },
    failedAt: { type: Date },
    errorMessage: { type: String, default: null },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
    parentPrintJobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PrintJob",
      default: null,
      index: true,
    },
    /**
     * Lightweight job-specific data only (not a full order dump).
     * KOT: { kotItems, specialNote, guestCount, tableNo, serverName, restaurantName }
     * BAR_RECEIPT: { kotItems/barItems, specialNote, guestCount, tableNo, serverName, restaurantName }
     * RECEIPT: { guestCount, tableNo, serverName } — totals come from Order
     */
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    /** Soft-hide when linked order is soft-deleted; restored with the order. */
    isActive: { type: Boolean, default: true, index: true },
    /** Prevents duplicate jobs for the same logical action */
    idempotencyKey: {
      type: String,
      index: true,
    },
  },
  { timestamps: true }
);

PrintJobSchema.index(
  { restaurantId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);
PrintJobSchema.index({ restaurantId: 1, createdAt: -1 });
PrintJobSchema.index({ restaurantId: 1, status: 1, createdAt: -1 });

export default mongoose.models.PrintJob || mongoose.model("PrintJob", PrintJobSchema);
