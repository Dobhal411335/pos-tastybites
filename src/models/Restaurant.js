import mongoose from 'mongoose';

const RestaurantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    email: { type: String, required: true, unique: true },
    phone: { type: String },
    address: { type: String },
    isActive: { type: Boolean, default: true },
    posSettings: {
      hideOptionQty: { type: Boolean, default: false },
    },
    onlineOrderingEnabled: { type: Boolean, default: true },
    onlineOrderingMessage: { type: String, default: "" },
  },
  { timestamps: true }
);

export default mongoose.models.Restaurant || mongoose.model('Restaurant', RestaurantSchema);
