import { Schema, model, Types } from "mongoose";

// Product photos uploaded from the admin panel. They live in MongoDB so the API stays
// stateless and nothing is lost when the host wipes its disk on a redeploy.
export interface IImage {
  _id: Types.ObjectId;
  data: Buffer;
  contentType: string;
  size: number;
}

const imageSchema = new Schema<IImage>(
  {
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
  },
  { timestamps: true },
);

export const Image = model<IImage>("Image", imageSchema);
