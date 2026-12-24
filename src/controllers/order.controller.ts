import { Request, Response } from "express";
import { Order, Variant, IProduct } from "../models";
import { env } from "../config/env";
import { CustomError, hmacSha256, safeCompare } from "../utils";
import { checkoutSchema, verifyPaymentSchema, trackOrderQuery, validateCartSchema } from "../validators/order.validator";
import { createCheckout, verifyPayment, markOrderPaid } from "../services/order.service";

// Only what the customer needs to see - no internal ids or notes
const toPublicOrder = (order: any) => ({
  orderNumber: order.orderNumber,
  customer: order.customer,
  shippingAddress: order.shippingAddress,
  items: order.items,
  subtotal: order.subtotal,
  shippingFee: order.shippingFee,
  total: order.total,
  orderStatus: order.orderStatus,
  paymentStatus: order.paymentStatus,
  createdAt: order.createdAt,
});

// Lets the cart page refresh prices and stock before the customer pays.
// Nothing here is trusted at checkout - it is only for showing the right numbers.
export const validateCart = async (req: Request, res: Response) => {
  const { items } = validateCartSchema.parse(req.body);

  const variants = await Variant.find({ _id: { $in: items.map((i) => i.variantId) } }).populate<{
    product: IProduct;
  }>("product", "name slug status images");

  const lines = variants.map((variant) => {
    const product = variant.product as unknown as IProduct;
    return {
      variantId: variant.id,
      price: variant.price,
      stock: variant.stock,
      available: variant.isActive && product.status === "active" && variant.stock > 0,
    };
  });

  res.json({ success: true, lines });
};

export const checkout = async (req: Request, res: Response) => {
  const payload = await createCheckout(checkoutSchema.parse(req.body));
  res.status(201).json({ success: true, ...payload });
};

export const verifyOrderPayment = async (req: Request, res: Response) => {
  const order = await verifyPayment(verifyPaymentSchema.parse(req.body));
  res.json({ success: true, order: toPublicOrder(order) });
};

// The customer must know the email used on the order, so order numbers can't be browsed
export const trackOrder = async (req: Request, res: Response) => {
  const { email } = trackOrderQuery.parse(req.query);
  const order = await Order.findOne({ orderNumber: req.params.orderNumber, "customer.email": email }).lean();
  if (!order) throw new CustomError("We couldn't find an order with those details", 404);

  res.json({ success: true, order: toPublicOrder(order) });
};

/**
 * Razorpay webhook. This is the safety net for customers who pay and then
 * close the tab before the browser can call /verify.
 * It receives the RAW body because the signature is calculated over exact bytes.
 */
export const razorpayWebhook = async (req: Request, res: Response) => {
  if (!env.razorpay.webhookSecret) throw new CustomError("Webhook is not configured", 503);

  const signature = req.headers["x-razorpay-signature"];
  const rawBody = req.body as Buffer;
  const expected = hmacSha256(rawBody, env.razorpay.webhookSecret);

  if (typeof signature !== "string" || !safeCompare(expected, signature)) {
    throw new CustomError("Invalid webhook signature", 400);
  }

  const event = JSON.parse(rawBody.toString("utf8"));

  if (event.event === "payment.captured" || event.event === "order.paid") {
    const payment = event.payload?.payment?.entity;
    const order = await Order.findOne({ razorpayOrderId: payment?.order_id });

    // Same price check as the browser flow: ignore payments that don't match the order total
    if (order && payment.amount === order.total && payment.status === "captured") {
      await markOrderPaid(order.razorpayOrderId!, payment.id);
    }
  }

  res.json({ success: true });
};
