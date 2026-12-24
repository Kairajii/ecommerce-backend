import { Request, Response } from "express";
import { Category, Product } from "../models";
import { CustomError, escapeRegex } from "../utils";
import { publicProductQuery } from "../validators/product.validator";
import { withVariants } from "../services/product.service";

export const getCategories = async (_req: Request, res: Response) => {
  const categories = await Category.find().sort({ name: 1 }).lean();
  res.json({ success: true, categories });
};

export const getProducts = async (req: Request, res: Response) => {
  const { page, limit, search, category, sort, minPrice, maxPrice, featured } = publicProductQuery.parse(req.query);

  const filter: Record<string, any> = { status: "active" };

  if (category) {
    const cat = await Category.findOne({ slug: category }).select("_id");
    // unknown category -> empty result instead of showing everything
    filter.category = cat?._id ?? null;
  }
  if (search) filter.name = { $regex: escapeRegex(search), $options: "i" };
  if (featured === "true") filter.isFeatured = true;
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.minPrice = {
      ...(minPrice !== undefined && { $gte: minPrice }),
      ...(maxPrice !== undefined && { $lte: maxPrice }),
    };
  }

  const sortBy = {
    newest: { createdAt: -1 },
    price_asc: { minPrice: 1, _id: 1 },
    price_desc: { minPrice: -1, _id: 1 },
  }[sort] as Record<string, 1 | -1>;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate("category", "name slug")
      .sort(sortBy)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  res.json({
    success: true,
    products: await withVariants(products, true),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};

export const getProductBySlug = async (req: Request, res: Response) => {
  const product = await Product.findOne({ slug: req.params.slug, status: "active" })
    .populate("category", "name slug")
    .lean();
  if (!product) throw new CustomError("Product not found", 404);

  const [withStock] = await withVariants([product], true);

  const related = await Product.find({
    category: (product.category as any)._id,
    status: "active",
    _id: { $ne: product._id },
  })
    .populate("category", "name slug")
    .limit(4)
    .lean();

  res.json({
    success: true,
    product: withStock,
    related: await withVariants(related, true),
  });
};
