/**
 * Proves stock can't go below zero when many buyers race for the last units.
 * Run with a local/test database:  npm run test:stock
 * It creates its own product and deletes it afterwards.
 */
import "dotenv/config";
import mongoose from "mongoose";
import connectDB from "../config/database";
import { Category, Product, Variant } from "../models";
import { reserveStock } from "../services/stock.service";

const STOCK = 3;
const BUYERS = 25;

const run = async () => {
  await connectDB();

  const category = await Category.create({ name: `race-${Date.now()}`, slug: `race-${Date.now()}` });
  const product = await Product.create({ name: "Race Test", slug: `race-${Date.now()}`, category: category._id });
  const variant = await Variant.create({ product: product._id, sku: `RACE-${Date.now()}`, name: "x", price: 100, stock: STOCK });

  // every buyer tries to take 1 unit at the same moment
  const results = await Promise.allSettled(
    Array.from({ length: BUYERS }, () => reserveStock([{ variantId: variant._id, quantity: 1 }])),
  );

  const won = results.filter((r) => r.status === "fulfilled").length;
  const after = await Variant.findById(variant._id);

  console.log(`stock ${STOCK}, buyers ${BUYERS} -> succeeded ${won}, final stock ${after?.stock}`);

  await Variant.deleteOne({ _id: variant._id });
  await Product.deleteOne({ _id: product._id });
  await Category.deleteOne({ _id: category._id });

  if (won !== STOCK || after?.stock !== 0) {
    throw new Error("FAIL: oversold or stock went negative");
  }
  console.log("PASS: exactly the available units were sold, stock is 0");
};

run()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
