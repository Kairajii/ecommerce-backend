import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { HydratedDocument } from "mongoose";
import { Admin, IAdmin } from "../models";
import { CustomError } from "../utils";

declare module "express-serve-static-core" {
  interface Request {
    admin?: HydratedDocument<IAdmin>;
  }
}

export const signToken = (adminId: string) =>
  jwt.sign({ id: adminId }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });

export const verifyJWT = async (req: Request, _res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new CustomError("Please log in to continue", 401);
  }

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(header.slice(7), env.jwtSecret) as jwt.JwtPayload;
  } catch {
    throw new CustomError("Session expired. Please log in again", 401);
  }

  // Look the admin up on every request so a deactivated account loses access immediately
  const admin = await Admin.findById(payload.id);
  if (!admin || !admin.isActive) {
    throw new CustomError("Account not found or disabled", 401);
  }

  req.admin = admin;
  next();
};
