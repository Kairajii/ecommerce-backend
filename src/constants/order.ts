export const ORDER_STATUS = {
  AWAITING_PAYMENT: "awaiting_payment",
  CONFIRMED: "confirmed",
  SHIPPED: "shipped",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
} as const;

export const PAYMENT_STATUS = {
  PENDING: "pending",
  PAID: "paid",
  FAILED: "failed",
  REFUND_PENDING: "refund_pending",
  REFUNDED: "refunded",
} as const;

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];
export type PaymentStatus = (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];

// Statuses an admin may move an order to, from its current status.
// awaiting_payment is controlled by the payment flow, not by admins.
export const ADMIN_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  awaiting_payment: ["cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

// All money is stored in paise (1 INR = 100 paise) as integers.
export const CURRENCY = "INR";
export const SHIPPING_FEE = 8000; // Rs 80
export const FREE_SHIPPING_THRESHOLD = 99900; // free above Rs 999
export const MAX_QTY_PER_LINE = 10;
