import { z } from "zod";
import { ORDER_STATUS, PAYMENT_STATUS, MAX_QTY_PER_LINE } from "../constants/order";
import { objectId, paginationQuery } from "./common.validator";

// The client only sends WHAT it wants (variant + quantity). Prices, names
// and totals are always read from the database on the server.
export const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: objectId,
        quantity: z.number().int().min(1).max(MAX_QTY_PER_LINE),
      }),
    )
    .min(1, "Your cart is empty")
    .max(30),
  customer: z.object({
    name: z.string().trim().min(2, "Enter your full name").max(80),
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a valid 10 digit mobile number"),
  }),
  shippingAddress: z.object({
    line1: z.string().trim().min(3, "Address is required").max(150),
    line2: z.string().trim().max(150).optional(),
    city: z.string().trim().min(2, "City is required").max(60),
    state: z.string().trim().min(2, "State is required").max(60),
    pincode: z.string().trim().regex(/^\d{6}$/, "Enter a valid 6 digit pincode"),
  }),
});

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export const trackOrderQuery = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(Object.values(ORDER_STATUS) as [string, ...string[]]),
  note: z.string().trim().max(300).optional(),
});

export const adminOrderQuery = paginationQuery.extend({
  search: z.string().trim().optional(), // order number, name, email
  status: z.enum(Object.values(ORDER_STATUS) as [string, ...string[]]).optional(),
  paymentStatus: z.enum(Object.values(PAYMENT_STATUS) as [string, ...string[]]).optional(),
});

export const validateCartSchema = z.object({
  items: z.array(z.object({ variantId: objectId })).min(1).max(30),
});
