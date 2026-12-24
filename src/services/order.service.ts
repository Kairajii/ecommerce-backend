import { z } from "zod";
import { Types } from "mongoose";
import { env } from "../config/env";
import { razorpay } from "../config/razorpay";
import { Order, IOrder, Variant, IProduct } from "../models";
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  OrderStatus,
  CURRENCY,
  SHIPPING_FEE,
  FREE_SHIPPING_THRESHOLD,
  ADMIN_STATUS_TRANSITIONS,
} from "../constants/order";
import { CustomError, generateOrderNumber, hmacSha256, safeCompare } from "../utils";
import { checkoutSchema } from "../validators/order.validator";
import { reserveStock, releaseStock } from "./stock.service";

type CheckoutInput = z.infer<typeof checkoutSchema>;

const stockLines = (order: Pick<IOrder, "items">) =>
  order.items.map((item) => ({ variantId: item.variant, quantity: item.quantity }));

/**
 * Step 1 of checkout. Builds the order from database prices, holds the
 * stock, and creates the matching Razorpay order.
 */
export const createCheckout = async (input: CheckoutInput) => {
  // Merge repeated lines so the same variant is only reserved once
  const quantities = new Map<string, number>();
  for (const { variantId, quantity } of input.items) {
    quantities.set(variantId, (quantities.get(variantId) ?? 0) + quantity);
  }

  const variants = await Variant.find({
    _id: { $in: [...quantities.keys()] },
    isActive: true,
  }).populate<{ product: IProduct }>("product");

  if (variants.length !== quantities.size) {
    throw new CustomError("Some items in your cart are no longer available", 409, "ITEM_UNAVAILABLE");
  }

  const items = variants.map((variant) => {
    const product = variant.product as unknown as IProduct;
    if (product.status !== "active") {
      throw new CustomError(`${product.name} is no longer available`, 409, "ITEM_UNAVAILABLE");
    }
    return {
      product: product._id,
      variant: variant._id,
      name: product.name,
      variantName: variant.name,
      sku: variant.sku,
      image: product.images[0]?.url,
      price: variant.price, // price comes from the DB, never from the client
      quantity: quantities.get(variant.id)!,
    };
  });

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
  const total = subtotal + shippingFee;

  const order = await Order.create({
    orderNumber: generateOrderNumber(),
    customer: input.customer,
    shippingAddress: input.shippingAddress,
    items,
    subtotal,
    shippingFee,
    total,
    currency: CURRENCY,
    expiresAt: new Date(Date.now() + env.orderHoldMinutes * 60 * 1000),
    statusHistory: [{ status: ORDER_STATUS.AWAITING_PAYMENT }],
  });

  try {
    await reserveStock(stockLines(order));
    order.stockHeld = true;

    const razorpayOrder = await razorpay.orders.create({
      amount: total,
      currency: CURRENCY,
      receipt: order.orderNumber,
      notes: { orderNumber: order.orderNumber },
    });

    order.razorpayOrderId = razorpayOrder.id;
    await order.save();

    return {
      orderNumber: order.orderNumber,
      razorpayOrderId: razorpayOrder.id,
      amount: total,
      currency: CURRENCY,
      keyId: env.razorpay.keyId,
      expiresAt: order.expiresAt,
    };
  } catch (err) {
    // Out of stock, or Razorpay failed: give back any held stock and drop the order
    if (order.stockHeld) await releaseStock(stockLines(order));
    await Order.deleteOne({ _id: order._id });

    if (err instanceof CustomError) throw err;
    console.error("Razorpay order creation failed", err);
    throw new CustomError("Could not start the payment. Please try again.", 502);
  }
};

/**
 * Marks an order paid. Safe to call many times (browser verify + webhook
 * can both arrive) - only the first call changes anything.
 */
export const markOrderPaid = async (razorpayOrderId: string, paymentId: string) => {
  const order = await Order.findOneAndUpdate(
    {
      razorpayOrderId,
      paymentStatus: PAYMENT_STATUS.PENDING,
      orderStatus: ORDER_STATUS.AWAITING_PAYMENT,
    },
    {
      paymentStatus: PAYMENT_STATUS.PAID,
      orderStatus: ORDER_STATUS.CONFIRMED,
      razorpayPaymentId: paymentId,
      paidAt: new Date(),
      $unset: { expiresAt: 1 },
      $push: { statusHistory: { status: ORDER_STATUS.CONFIRMED, at: new Date(), note: "Payment received" } },
    },
    { new: true },
  );

  if (order) return order;

  const existing = await Order.findOne({ razorpayOrderId });
  if (!existing) throw new CustomError("Order not found", 404);

  // The customer paid after the hold expired and the order was cancelled.
  // Try to take the stock again; if it is gone, flag the order for a refund.
  if (existing.orderStatus === ORDER_STATUS.CANCELLED && existing.paymentStatus === PAYMENT_STATUS.PENDING) {
    return recoverLatePayment(existing, paymentId);
  }

  return existing; // already paid - nothing to do
};

const recoverLatePayment = async (order: IOrder & { save: () => Promise<unknown> }, paymentId: string) => {
  const claimed = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: PAYMENT_STATUS.PENDING, orderStatus: ORDER_STATUS.CANCELLED },
    { razorpayPaymentId: paymentId, paidAt: new Date() },
    { new: true },
  );
  if (!claimed) return Order.findById(order._id) as Promise<IOrder>; // someone else handled it

  try {
    await reserveStock(stockLines(claimed));
    claimed.set({
      stockHeld: true,
      paymentStatus: PAYMENT_STATUS.PAID,
      orderStatus: ORDER_STATUS.CONFIRMED,
      note: "Payment arrived after the hold expired; stock was re-reserved.",
    });
    claimed.statusHistory.push({ status: ORDER_STATUS.CONFIRMED, at: new Date(), note: "Late payment accepted" });
  } catch {
    claimed.set({
      paymentStatus: PAYMENT_STATUS.REFUND_PENDING,
      note: "Payment arrived after the hold expired and the items sold out. Refund this payment in Razorpay.",
    });
  }
  await claimed.save();
  return claimed;
};

/**
 * Checks the payment with Razorpay itself (signature + payment record) before
 * trusting anything the browser says.
 */
export const verifyPayment = async (input: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}) => {
  const expected = hmacSha256(`${input.razorpay_order_id}|${input.razorpay_payment_id}`, env.razorpay.keySecret);
  if (!safeCompare(expected, input.razorpay_signature)) {
    throw new CustomError("Payment verification failed", 400, "BAD_SIGNATURE");
  }

  const order = await Order.findOne({ razorpayOrderId: input.razorpay_order_id });
  if (!order) throw new CustomError("Order not found", 404);

  // Signature proves the ids belong together; this proves the money is real
  const payment = await razorpay.payments.fetch(input.razorpay_payment_id);
  const paid = payment.status === "captured" || payment.status === "authorized";

  if (payment.order_id !== order.razorpayOrderId || Number(payment.amount) !== order.total || !paid) {
    throw new CustomError("Payment details do not match this order", 400, "PAYMENT_MISMATCH");
  }

  return markOrderPaid(input.razorpay_order_id, input.razorpay_payment_id);
};

/** Cancels an unpaid order and returns its stock. Exactly-once thanks to the stockHeld flip. */
export const cancelOrderAndRelease = async (orderId: Types.ObjectId | string, note: string, allowPaid = false) => {
  const order = await Order.findOneAndUpdate(
    {
      _id: orderId,
      orderStatus: { $ne: ORDER_STATUS.CANCELLED },
      ...(allowPaid ? {} : { paymentStatus: PAYMENT_STATUS.PENDING }),
    },
    {
      orderStatus: ORDER_STATUS.CANCELLED,
      $unset: { expiresAt: 1 },
      $push: { statusHistory: { status: ORDER_STATUS.CANCELLED, at: new Date(), note } },
    },
    { new: true },
  );
  if (!order) return null;

  const wasHolding = await Order.findOneAndUpdate({ _id: order._id, stockHeld: true }, { stockHeld: false });
  if (wasHolding) await releaseStock(stockLines(order));

  if (order.paymentStatus === PAYMENT_STATUS.PAID) {
    order.paymentStatus = PAYMENT_STATUS.REFUND_PENDING;
    await order.save();
  }
  return order;
};

/** Called by the background job: cancel unpaid orders whose hold ran out. */
export const expireUnpaidOrders = async () => {
  const expired = await Order.find({
    orderStatus: ORDER_STATUS.AWAITING_PAYMENT,
    paymentStatus: PAYMENT_STATUS.PENDING,
    expiresAt: { $lt: new Date() },
  }).select("_id");

  for (const { _id } of expired) {
    await cancelOrderAndRelease(_id, "Payment not completed in time");
  }
  return expired.length;
};

/** Admin moves an order along: confirmed -> shipped -> delivered, or cancel. */
export const updateOrderStatus = async (orderId: string, status: OrderStatus, note?: string) => {
  const order = await Order.findById(orderId);
  if (!order) throw new CustomError("Order not found", 404);

  const allowed = ADMIN_STATUS_TRANSITIONS[order.orderStatus];
  if (!allowed.includes(status)) {
    throw new CustomError(`Cannot change an order from "${order.orderStatus}" to "${status}"`, 400);
  }

  if (status === ORDER_STATUS.CANCELLED) {
    const cancelled = await cancelOrderAndRelease(order._id, note || "Cancelled by admin", true);
    if (!cancelled) throw new CustomError("Order could not be cancelled", 409);
    return cancelled;
  }

  // Match on the old status so two admins can't both apply a conflicting change
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, orderStatus: order.orderStatus },
    {
      orderStatus: status,
      $push: { statusHistory: { status, at: new Date(), note } },
    },
    { new: true },
  );
  if (!updated) throw new CustomError("Order was updated by someone else. Refresh and try again.", 409);
  return updated;
};


/**
 * Refunds a cancelled-but-paid order through Razorpay (full amount).
 * Only orders flagged refund_pending can be refunded, and Razorpay itself
 * refuses a second full refund on the same payment, so a double click is safe.
 */
export const refundOrder = async (orderId: string, note?: string) => {
  const order = await Order.findById(orderId);
  if (!order) throw new CustomError("Order not found", 404);
  if (order.paymentStatus === PAYMENT_STATUS.REFUNDED) throw new CustomError("This order is already refunded", 409);
  if (order.paymentStatus !== PAYMENT_STATUS.REFUND_PENDING || !order.razorpayPaymentId) {
    throw new CustomError("Only a paid order that was cancelled can be refunded", 400);
  }

  let refund;
  try {
    refund = await razorpay.payments.refund(order.razorpayPaymentId, {
      amount: order.total,
      notes: { orderNumber: order.orderNumber },
    });
  } catch (err) {
    const e = err as { statusCode?: number; error?: { description?: string } };
    const reason =
      e.error?.description || (e.statusCode === 404 ? "Razorpay has no payment with this id" : "Razorpay rejected the refund");
    throw new CustomError(`Refund failed: ${reason}`, 502);
  }

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: PAYMENT_STATUS.REFUND_PENDING },
    {
      paymentStatus: PAYMENT_STATUS.REFUNDED,
      razorpayRefundId: refund.id,
      refundedAt: new Date(),
      $push: {
        statusHistory: { status: order.orderStatus, at: new Date(), note: note || `Refunded ${order.total / 100} INR (${refund.id})` },
      },
    },
    { new: true },
  );
  return updated ?? (await Order.findById(order._id));
};
