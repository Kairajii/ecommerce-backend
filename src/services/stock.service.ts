import { Types } from "mongoose";
import { Variant } from "../models";
import { CustomError } from "../utils";

export interface StockLine {
  variantId: Types.ObjectId | string;
  quantity: number;
}

/**
 * Takes stock for every line, all or nothing.
 *
 * Each decrement is ONE atomic update that only matches when
 * `stock >= quantity`. MongoDB applies updates to a document one at a time,
 * so if two buyers race for the last unit, exactly one update matches and the
 * other gets modifiedCount 0. Stock can never go below zero.
 *
 * If a later line fails, the lines already taken are put back.
 */
export const reserveStock = async (lines: StockLine[]) => {
  const reserved: StockLine[] = [];

  try {
    for (const line of lines) {
      const result = await Variant.updateOne(
        { _id: line.variantId, isActive: true, stock: { $gte: line.quantity } },
        { $inc: { stock: -line.quantity } },
      );

      if (result.modifiedCount !== 1) {
        throw new CustomError(
          "Sorry, one of the items just sold out or has less stock than you asked for",
          409,
          "OUT_OF_STOCK",
        );
      }
      reserved.push(line);
    }
  } catch (err) {
    await releaseStock(reserved);
    throw err;
  }
};

export const releaseStock = async (lines: StockLine[]) => {
  if (!lines.length) return;

  await Variant.bulkWrite(
    lines.map((line) => ({
      updateOne: {
        filter: { _id: line.variantId },
        update: { $inc: { stock: line.quantity } },
      },
    })),
  );
};

/** Admin stock edit: set an exact number, or add / remove units. Never goes below 0. */
export const updateVariantStock = async (
  variantId: string,
  input: { mode: "set" | "adjust"; quantity: number },
) => {
  const filter =
    input.mode === "set"
      ? { _id: variantId }
      : // for a negative adjustment only match when enough stock remains
        { _id: variantId, stock: { $gte: input.quantity < 0 ? -input.quantity : 0 } };

  const update =
    input.mode === "set" ? { $set: { stock: input.quantity } } : { $inc: { stock: input.quantity } };

  const variant = await Variant.findOneAndUpdate(filter, update, { new: true });
  if (!variant) {
    const exists = await Variant.exists({ _id: variantId });
    if (!exists) throw new CustomError("Variant not found", 404);
    throw new CustomError("Not enough stock to remove that many units", 400);
  }
  return variant;
};
