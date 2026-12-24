import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { Admin } from "../models";
import { signToken } from "../middlewares";
import { CustomError } from "../utils";
import { loginSchema } from "../validators/auth.validator";

// Compared against when the email is unknown, so response time doesn't reveal which emails exist
const DUMMY_HASH = "$2a$12$C6UzMDM.H6dfI/f/IKcEeO5G8kFb6mQy3p0V0bJf1kq6wQ1H5vF3W";

export const login = async (req: Request, res: Response) => {
  const { email, password } = loginSchema.parse(req.body);

  const admin = await Admin.findOne({ email }).select("+password");
  const matches = await bcrypt.compare(password, admin?.password ?? DUMMY_HASH);

  if (!admin || !matches || !admin.isActive) {
    throw new CustomError("Invalid email or password", 401);
  }

  admin.lastLoginAt = new Date();
  await admin.save();

  res.json({
    success: true,
    token: signToken(admin.id),
    admin: { id: admin.id, name: admin.name, email: admin.email },
  });
};

export const getMe = async (req: Request, res: Response) => {
  const { id, name, email } = req.admin!;
  res.json({ success: true, admin: { id, name, email } });
};
