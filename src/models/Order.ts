import { Schema, model, Types } from "mongoose";
import { ORDER_STATUS, PAYMENT_STATUS, OrderStatus, PaymentStatus } from "../constants/order";

export interface IOrderItem {
  product: Types.ObjectId;
  variant: Types.ObjectId;
  // Snapshot of what the customer bought. Later edits to the product
  // or its price must not change past orders.
  name: string;
  variantName: string;
  sku: string;
  image?: string;
  price: number;
  quantity: number;
}

export interface IOrder {
  _id: Types.ObjectId;
  orderNumber: string;
  customer: { name: string; email: string; phone: string };
  shippingAddress: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  items: IOrderItem[];
  subtotal: number;
  shippingFee: number;
  total: number;
  currency: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpayRefundId?: string;
  refundedAt?: Date;
  // true while this order is holding units out of stock. Flipped atomically
  // so stock is released exactly once.
  stockHeld: boolean;
  expiresAt?: Date;
  paidAt?: Date;
  note?: string;
  statusHistory: { status: OrderStatus; at: Date; note?: string }[];
  createdAt: Date;
  updatedAt: Date;
}

const orderItemSchema = new Schema<IOrderItem>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    variant: { type: Schema.Types.ObjectId, ref: "Variant", required: true },
    name: { type: String, required: true },
    variantName: { type: String, required: true },
    sku: { type: String, required: true },
    image: String,
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const orderSchema = new Schema<IOrder>(
  {
    orderNumber: { type: String, required: true, unique: true },
    customer: {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, lowercase: true, trim: true, index: true },
      phone: { type: String, required: true, trim: true },
    },
    shippingAddress: {
      line1: { type: String, required: true, trim: true },
      line2: { type: String, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true, trim: true },
    },
    items: { type: [orderItemSchema], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    shippingFee: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "INR" },
    orderStatus: {
      type: String,
      enum: Object.values(ORDER_STATUS),
      default: ORDER_STATUS.AWAITING_PAYMENT,
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: Object.values(PAYMENT_STATUS),
      default: PAYMENT_STATUS.PENDING,
      index: true,
    },
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayPaymentId: String,
    razorpayRefundId: String,
    refundedAt: Date,
    stockHeld: { type: Boolean, default: false },
    expiresAt: Date,
    paidAt: Date,
    note: String,
    statusHistory: [
      {
        _id: false,
        status: { type: String, enum: Object.values(ORDER_STATUS) },
        at: { type: Date, default: Date.now },
        note: String,
      },
    ],
  },
  { timestamps: true },
);

orderSchema.index({ createdAt: -1 });

export const Order = model<IOrder>("Order", orderSchema);
