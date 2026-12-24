import { z } from "zod";
import { Product, Variant, Category } from "../models";
import { CustomError, slugify } from "../utils";
import { productBodySchema } from "../validators/product.validator";

type ProductBody = z.infer<typeof productBodySchema>;

const uniqueSlug = async (name: string, ignoreId?: string) => {
  const base = slugify(name) || "product";
  let slug = base;
  let count = 1;

  while (await Product.exists({ slug, ...(ignoreId && { _id: { $ne: ignoreId } }) })) {
    slug = `${base}-${++count}`;
  }
  return slug;
};

const recalcMinPrice = async (productId: string) => {
  const cheapest = await Variant.findOne({ product: productId, isActive: true }).sort({ price: 1 });
  await Product.updateOne({ _id: productId }, { minPrice: cheapest?.price ?? 0 });
};

export const createProduct = async (body: ProductBody) => {
  if (!(await Category.exists({ _id: body.category }))) {
    throw new CustomError("Category does not exist", 400);
  }

  const { variants, ...productData } = body;
  const product = await Product.create({
    ...productData,
    slug: await uniqueSlug(body.name),
  });

  try {
    await Variant.insertMany(variants.map((v) => ({ ...v, product: product._id })));
  } catch (err) {
    // keep the catalogue clean if a variant (e.g. duplicate SKU) is rejected
    await Product.deleteOne({ _id: product._id });
    throw err;
  }

  await recalcMinPrice(product.id);
  return product;
};

export const updateProduct = async (productId: string, body: ProductBody) => {
  const product = await Product.findById(productId);
  if (!product) throw new CustomError("Product not found", 404);

  if (!(await Category.exists({ _id: body.category }))) {
    throw new CustomError("Category does not exist", 400);
  }

  const { variants, ...productData } = body;
  product.set({
    ...productData,
    slug: product.name === body.name ? product.slug : await uniqueSlug(body.name, productId),
  });
  await product.save();

  const existing = await Variant.find({ product: productId });
  const keptIds = new Set<string>();

  for (const incoming of variants) {
    const current = incoming._id && existing.find((v) => v.id === incoming._id);

    if (current) {
      // stock is deliberately NOT updated here - see stockUpdateSchema
      const { _id, stock, ...fields } = incoming;
      current.set(fields);
      await current.save();
      keptIds.add(current.id);
    } else {
      const created = await Variant.create({ ...incoming, product: productId });
      keptIds.add(created.id);
    }
  }

  // Variants removed in the form are switched off, not deleted,
  // so old orders still point at a real record.
  const removed = existing.filter((v) => !keptIds.has(v.id));
  if (removed.length) {
    await Variant.updateMany({ _id: { $in: removed.map((v) => v._id) } }, { isActive: false });
  }

  await recalcMinPrice(productId);
  return product;
};

/** Attach variants to a list of products with one query (avoids N+1). */
export const withVariants = async <T extends { _id: any }>(
  products: T[],
  onlyActive: boolean,
) => {
  const variants = await Variant.find({
    product: { $in: products.map((p) => p._id) },
    ...(onlyActive && { isActive: true }),
  })
    .sort({ price: 1 })
    .lean();

  const byProduct = new Map<string, typeof variants>();
  for (const variant of variants) {
    const key = String(variant.product);
    byProduct.set(key, [...(byProduct.get(key) ?? []), variant]);
  }

  return products.map((product) => ({
    ...product,
    variants: byProduct.get(String(product._id)) ?? [],
  }));
};
