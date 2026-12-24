import { z } from "zod";
import { PRODUCT_STATUS } from "../models";
import { objectId, paginationQuery } from "./common.validator";

// Prices are sent in paise (integers)
const variantSchema = z.object({
  _id: objectId.optional(), // present when editing an existing variant
  sku: z.string().trim().min(1, "SKU is required").max(40),
  name: z.string().trim().min(1, "Variant name is required").max(60),
  price: z.number().int("Price must be in paise").min(100, "Price must be at least Rs 1"),
  compareAtPrice: z.number().int().min(0).nullish().transform((v) => v ?? undefined),
  // Only used when a variant is first created. Existing stock is changed
  // through the stock endpoint so a stale form can't overwrite live sales.
  stock: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
});

export const productBodySchema = z
  .object({
    name: z.string().trim().min(2, "Name is required").max(120),
    description: z.string().trim().max(5000).default(""),
    category: objectId,
    images: z
      .array(z.object({ url: z.url("Image must be a valid URL"), alt: z.string().optional() }))
      .max(8)
      .default([]),
    tags: z.array(z.string().trim().min(1)).max(15).default([]),
    status: z.enum(PRODUCT_STATUS).default("draft"),
    isFeatured: z.boolean().default(false),
    variants: z.array(variantSchema).min(1, "Add at least one variant"),
  })
  .refine(
    (data) => new Set(data.variants.map((v) => v.sku.toUpperCase())).size === data.variants.length,
    { message: "Variant SKUs must be unique", path: ["variants"] },
  );

export const stockUpdateSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("set"), quantity: z.number().int().min(0) }),
  z.object({ mode: z.literal("adjust"), quantity: z.number().int() }),
]);

export const publicProductQuery = paginationQuery.extend({
  search: z.string().trim().optional(),
  category: z.string().trim().optional(), // category slug
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
  minPrice: z.coerce.number().int().min(0).optional(), // paise
  maxPrice: z.coerce.number().int().min(0).optional(),
  featured: z.enum(["true", "false"]).optional(),
});

export const adminProductQuery = paginationQuery.extend({
  search: z.string().trim().optional(),
  status: z.enum(PRODUCT_STATUS).optional(),
  category: objectId.optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(60),
  image: z.url().optional().or(z.literal("")),
});
