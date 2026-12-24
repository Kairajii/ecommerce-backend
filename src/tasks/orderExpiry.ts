import { expireUnpaidOrders } from "../services/order.service";

const EVERY_MINUTE = 60 * 1000;

// Unpaid orders hold stock. If the customer never pays, give the stock back.
export const startOrderExpiryJob = () => {
  const run = async () => {
    try {
      const count = await expireUnpaidOrders();
      if (count) console.log(`Released stock from ${count} unpaid order(s)`);
    } catch (err) {
      console.error("Order expiry job failed", err);
    }
  };

  run();
  return setInterval(run, EVERY_MINUTE);
};
