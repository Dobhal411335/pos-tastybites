import mongoose from "mongoose";

export const DAYS_OF_WEEK = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const DayDiscountSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
      index: true,
    },
    dayOfWeek: {
      type: String,
      enum: DAYS_OF_WEEK,
      required: true,
    },
    targetType: {
      type: String,
      enum: ["category", "product"],
      required: true,
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null,
    },
    discountType: {
      type: String,
      enum: ["percent", "amount"],
      required: true,
    },
    value: {
      type: Number,
      required: true,
      min: 0,
    },
    scheduleType: {
      type: String,
      enum: ["weekly", "monthly", "custom"],
      default: "weekly",
    },
    /** YYYY-MM when scheduleType === 'monthly' */
    monthYear: {
      type: String,
      default: null,
    },
    /** YYYY-MM-DD start/end when scheduleType === 'custom' */
    customStartDate: {
      type: String,
      default: null,
    },
    customEndDate: {
      type: String,
      default: null,
    },
    /** Legacy YYYY-MM-DD[] when scheduleType === 'custom' */
    customDates: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      default: null,
    },
  },
  { timestamps: true },
);

DayDiscountSchema.index({ restaurant: 1, dayOfWeek: 1, isActive: 1 });
DayDiscountSchema.index({ restaurant: 1, targetType: 1, category: 1, product: 1 });

export default mongoose.models.DayDiscount ||
  mongoose.model("DayDiscount", DayDiscountSchema);
