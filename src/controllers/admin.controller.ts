import { Request, Response } from "express";
import { Category, Order, Product, Variant } from "../models";
import { CustomError, escapeRegex, slugify } from "../utils";
import { PAYMENT_STATUS, ORDER_STATUS, OrderStatus } from "../constants/order";
import {
  adminProductQuery,
  categorySchema,
  productBodySchema,
  stockUpdateSchema,
} from "../validators/product.validator";
import { adminOrderQuery, updateOrderStatusSchema } from "../validators/order.validator";
import { createProduct, updateProduct, withVariants } from "../services/product.service";
import { updateVariantStock } from "../services/stock.service";
import { refundOrder, updateOrderStatus } from "../services/order.service";

const LOW_STOCK_LIMIT = 5;

// ---------- Dashboard ----------

export const getDashboard = async (_req: Request, res: Response) => {
  const [orderCounts, revenue, lowStock, recentOrders, productCount] = await Promise.all([
    Order.aggregate([{ $group: { _id: "$orderStatus", count: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { paymentStatus: PAYMENT_STATUS.PAID, orderStatus: { $ne: ORDER_STATUS.CANCELLED } } },
      { $group: { _id: null, total: { $sum: "$total" }, orders: { $sum: 1 } } },
    ]),
    Variant.find({ isActive: true, stock: { $lte: LOW_STOCK_LIMIT } })
      .populate("product", "name")
      .sort({ stock: 1 })
      .limit(8)
      .lean(),
    Order.find({ orderStatus: { $ne: ORDER_STATUS.AWAITING_PAYMENT } })
      .sort({ createdAt: -1 })
      .limit(6)
      .select("orderNumber customer.name total orderStatus paymentStatus createdAt")
      .lean(),
    Product.countDocuments(),
  ]);

  res.json({
    success: true,
    stats: {
      revenue: revenue[0]?.total ?? 0,
      paidOrders: revenue[0]?.orders ?? 0,
      products: productCount,
      ordersByStatus: Object.fromEntries(orderCounts.map((row) => [row._id, row.count])),
    },
    lowStock,
    recentOrders,
  });
};

// ---------- Categories ----------

export const createCategory = async (req: Request, res: Response) => {
  const { name, image } = categorySchema.parse(req.body);
  const category = await Category.create({ name, slug: slugify(name), image: image || undefined });
  res.status(201).json({ success: true, category });
};

export const deleteCategory = async (req: Request, res: Response) => {
  if (await Product.exists({ category: req.params.id })) {
    throw new CustomError("This category still has products. Move or delete them first.", 409);
  }
  await Category.deleteOne({ _id: req.params.id });
  res.json({ success: true, message: "Category deleted" });
};

// ---------- Products ----------

export const listProducts = async (req: Request, res: Response) => {
  const { page, limit, search, status, category } = adminProductQuery.parse(req.query);

  const filter: Record<string, any> = {
    ...(status && { status }),
    ...(category && { category }),
    ...(search && { name: { $regex: escapeRegex(search), $options: "i" } }),
  };

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate("category", "name slug")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  res.json({
    success: true,
    products: await withVariants(products, false),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};

export const getProduct = async (req: Request, res: Response) => {
  const product = await Product.findById(req.params.id).lean();
  if (!product) throw new CustomError("Product not found", 404);

  const [withStock] = await withVariants([product], false);
  res.json({ success: true, product: withStock });
};

export const addProduct = async (req: Request, res: Response) => {
  const product = await createProduct(productBodySchema.parse(req.body));
  res.status(201).json({ success: true, message: "Product created", productId: product.id });
};

export const editProduct = async (req: Request, res: Response) => {
  await updateProduct(req.params.id as string, productBodySchema.parse(req.body));
  res.json({ success: true, message: "Product updated" });
};

export const archiveProduct = async (req: Request, res: Response) => {
  // Products are archived, not deleted, so past orders keep a valid reference
  const product = await Product.findByIdAndUpdate(req.params.id, { status: "archived" });
  if (!product) throw new CustomError("Product not found", 404);
  res.json({ success: true, message: "Product archived" });
};

export const setVariantStock = async (req: Request, res: Response) => {
  const variant = await updateVariantStock(req.params.variantId as string, stockUpdateSchema.parse(req.body));
  res.json({ success: true, variant });
};

// ---------- Orders ----------

export const listOrders = async (req: Request, res: Response) => {
  const { page, limit, search, status, paymentStatus } = adminOrderQuery.parse(req.query);

  const filter: Record<string, any> = {
    // unpaid carts waiting on the payment screen are noise unless asked for
    ...(status ? { orderStatus: status } : { orderStatus: { $ne: ORDER_STATUS.AWAITING_PAYMENT } }),
    ...(paymentStatus && { paymentStatus }),
  };

  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: "i" };
    filter.$or = [{ orderNumber: pattern }, { "customer.name": pattern }, { "customer.email": pattern }];
  }

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select("-statusHistory")
      .lean(),
    Order.countDocuments(filter),
  ]);

  res.json({
    success: true,
    orders,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};

export const getOrder = async (req: Request, res: Response) => {
  const order = await Order.findById(req.params.id).lean();
  if (!order) throw new CustomError("Order not found", 404);
  res.json({ success: true, order });
};

export const refundOrderPayment = async (req: Request, res: Response) => {
  const order = await refundOrder(req.params.id as string, req.body?.note);
  res.json({ success: true, message: "Refund issued", order });
};

export const changeOrderStatus = async (req: Request, res: Response) => {
  const { status, note } = updateOrderStatusSchema.parse(req.body);
  const order = await updateOrderStatus(req.params.id as string, status as OrderStatus, note);
  res.json({ success: true, message: `Order marked as ${status}`, order });
};
