import mongoose from 'mongoose';

const ChoiceOptionSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  // Catalog options: [{ name, price }]. Legacy string values still accepted via normalize.
  subChoices: { type: [mongoose.Schema.Types.Mixed], default: [] },
});

const CategoryAddonSchema = new mongoose.Schema({
  name: { type: String, required: true },
  price: { type: Number, required: true, default: 0 },
  size: { type: String, default: 'Regular' },
  status: { type: Boolean, default: true },
  choiceOptions: { type: [ChoiceOptionSchema], default: [] },
});

const CategorySchema = new mongoose.Schema(
  {
    restaurant: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    name: { type: String, required: true, trim: true },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
    addons: { type: [CategoryAddonSchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
  },
  { timestamps: true }
);

CategorySchema.index({ restaurant: 1, status: 1 });
CategorySchema.index({ restaurant: 1, name: 1 });

export default mongoose.models.Category || mongoose.model('Category', CategorySchema);
