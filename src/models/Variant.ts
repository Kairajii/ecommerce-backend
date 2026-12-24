import { Schema, model, Types } from "mongoose";

export interface IVariant {
  _id: Types.ObjectId;
  product: Types.ObjectId;
  sku: string;
  name: string; // e.g. "50 ml" or "Rose Nude"
  price: number; // paise
  compareAtPrice?: number; // paise, original price before discount
  stock: number;
  isActive: boolean;
}

// Variants live in their own collection (not embedded in Product) so stock can
// be decremented with a single atomic conditional update per variant. That is
// what stops two buyers from taking the last item at the same time.
const variantSchema = new Schema<IVariant>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0, validate: Number.isInteger },
    compareAtPrice: { type: Number, min: 0 },
    // min: 0 is a second line of defence behind the conditional update
    stock: { type: Number, required: true, default: 0, min: 0, validate: Number.isInteger },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Variant = model<IVariant>("Variant", variantSchema);
