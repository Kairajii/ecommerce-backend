import { Schema, model, Types } from "mongoose";

export const PRODUCT_STATUS = ["draft", "active", "archived"] as const;
export type ProductStatus = (typeof PRODUCT_STATUS)[number];

export interface IProduct {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  images: { url: string; alt?: string }[];
  category: Types.ObjectId;
  tags: string[];
  status: ProductStatus;
  isFeatured: boolean;
  // Lowest active variant price (paise). Kept on the product so the
  // listing page can sort and filter by price without joining variants.
  minPrice: number;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true },
    description: { type: String, default: "" },
    images: [{ _id: false, url: { type: String, required: true }, alt: String }],
    category: { type: Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    tags: [{ type: String, trim: true, lowercase: true }],
    status: { type: String, enum: PRODUCT_STATUS, default: "draft", index: true },
    isFeatured: { type: Boolean, default: false },
    minPrice: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

productSchema.index({ name: "text", tags: "text" });

export const Product = model<IProduct>("Product", productSchema);
