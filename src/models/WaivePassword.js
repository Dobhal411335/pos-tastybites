import mongoose from "mongoose";

const WaivePasswordUsageSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
    },
    employeeName: { type: String, default: "" },
    employeeRole: { type: String, default: "" },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      default: null,
    },
    orderNumber: { type: String, default: "" },
    tableNo: { type: String, default: "" },
    reason: { type: String, default: "" },
    enteredPassword: { type: String, default: "" },
    /** Full order reference snapshot captured at waive time */
    orderSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    usedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const WaivePasswordSchema = new mongoose.Schema(
  {
    restaurantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
      index: true,
    },
    /** Stored as plain string per admin requirement (not hashed) */
    password: {
      type: String,
      required: true,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    createdByName: {
      type: String,
      default: "",
    },
    usageCount: {
      type: Number,
      default: 0,
    },
    usageLogs: {
      type: [WaivePasswordUsageSchema],
      default: [],
    },
    deactivatedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

WaivePasswordSchema.index({ restaurantId: 1, isActive: 1, createdAt: -1 });

export default mongoose.models.WaivePassword ||
  mongoose.model("WaivePassword", WaivePasswordSchema);
