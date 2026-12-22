import mongoose from "mongoose";
import { DEFAULT_COLOR_PALETTE } from "@/lib/theme/colorPalette";

const RestaurantThemeSchema = new mongoose.Schema(
  {
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      required: true,
      unique: true,
      index: true,
    },
    presetId: {
      type: String,
      default: "tasty-bites-classic",
      trim: true,
    },
    primary: { type: String, default: DEFAULT_COLOR_PALETTE.primary },
    primaryHover: { type: String, default: DEFAULT_COLOR_PALETTE.primaryHover },
    primaryForeground: { type: String, default: DEFAULT_COLOR_PALETTE.primaryForeground },
    secondary: { type: String, default: DEFAULT_COLOR_PALETTE.secondary },
    secondaryHover: { type: String, default: DEFAULT_COLOR_PALETTE.secondaryHover },
    secondaryForeground: { type: String, default: DEFAULT_COLOR_PALETTE.secondaryForeground },
    destructive: { type: String, default: DEFAULT_COLOR_PALETTE.destructive },
    destructiveHover: { type: String, default: DEFAULT_COLOR_PALETTE.destructiveHover },
    destructiveForeground: { type: String, default: DEFAULT_COLOR_PALETTE.destructiveForeground },
    success: { type: String, default: DEFAULT_COLOR_PALETTE.success },
    warning: { type: String, default: DEFAULT_COLOR_PALETTE.warning },
    background: { type: String, default: DEFAULT_COLOR_PALETTE.background },
    surface: { type: String, default: DEFAULT_COLOR_PALETTE.surface },
    surfaceMuted: { type: String, default: DEFAULT_COLOR_PALETTE.surfaceMuted },
    headerBg: { type: String, default: DEFAULT_COLOR_PALETTE.headerBg },
    sidebarBg: { type: String, default: DEFAULT_COLOR_PALETTE.sidebarBg },
    foreground: { type: String, default: DEFAULT_COLOR_PALETTE.foreground },
    mutedForeground: { type: String, default: DEFAULT_COLOR_PALETTE.mutedForeground },
    border: { type: String, default: DEFAULT_COLOR_PALETTE.border },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);

export default mongoose.models.RestaurantTheme ||
  mongoose.model("RestaurantTheme", RestaurantThemeSchema);
