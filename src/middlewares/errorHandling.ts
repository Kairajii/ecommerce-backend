import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { CustomError } from "../utils";
import { isProd } from "../config/env";

export const notFound = (req: Request, _res: Response, next: NextFunction) => {
  next(new CustomError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
};

export const serverError = (err: any, _req: Request, res: Response, _next: NextFunction) => {
  // Invalid request body / query
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: err.issues[0]?.message || "Invalid request",
      errors: err.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  // Duplicate key (e.g. SKU or slug already used)
  if (err?.code === 11000) {
    // the driver names the clashing field differently depending on the call, so check each place
    const field =
      Object.keys(err.keyPattern || err.keyValue || {})[0] ||
      /index: (\w+?)_\d/.exec(err.message || "")?.[1] ||
      "value";
    return res.status(409).json({ success: false, message: `That ${field} already exists` });
  }

  // Malformed ObjectId in a URL
  if (err?.name === "CastError") {
    return res.status(400).json({ success: false, message: "Invalid id" });
  }

  const status = err.status || 500;
  if (status >= 500) console.error(err);

  res.status(status).json({
    success: false,
    message: status >= 500 && isProd ? "Something went wrong" : err.message || "Internal Server Error",
    ...(err.code ? { code: err.code } : {}),
  });
};
