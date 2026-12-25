import { NextFunction, Request, Response } from "express";
import path from "path";
import { isValidObjectId } from "mongoose";
import { Image } from "../models";
import { CustomError } from "../utils";
import { env } from "../config/env";

export const UPLOAD_DIR = path.resolve(process.cwd(), "uploads");
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

// Allowed types, checked against the file's real first bytes, not just the header the client sent
const detectType = (buf: Buffer): { ext: string; mime: string } | null => {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: "png", mime: "image/png" };
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return { ext: "webp", mime: "image/webp" };
  }
  if (buf.length > 6 && ["GIF87a", "GIF89a"].includes(buf.toString("ascii", 0, 6))) return { ext: "gif", mime: "image/gif" };
  return null;
};

// The browser sends the file as the raw request body (Content-Type: image/*)
export const uploadImage = async (req: Request, res: Response) => {
  const body = req.body as unknown;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new CustomError("Send the image as the request body with an image content type (png, jpeg, webp or gif)", 400);
  }
  if (body.length > MAX_UPLOAD_BYTES) throw new CustomError("Image must be 5 MB or smaller", 413);

  const type = detectType(body);
  if (!type) throw new CustomError("Only png, jpeg, webp and gif images are allowed", 415);

  const image = await Image.create({ data: body, contentType: type.mime, size: body.length });

  const base = env.publicUrl || `${req.protocol}://${req.get("host")}`;
  res.status(201).json({ success: true, url: `${base}/uploads/${image._id}.${type.ext}` });
};

// GET /uploads/<id>.<ext>. Ids that are not in the database fall through to the local
// uploads folder, which still holds photos uploaded before images moved into MongoDB.
export const serveImage = async (req: Request, res: Response, next: NextFunction) => {
  const id = path.parse(String(req.params.file)).name;
  if (!isValidObjectId(id)) return next();

  const image = await Image.findById(id);
  if (!image) return next();

  res.setHeader("Content-Type", image.contentType);
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(image.data);
};
