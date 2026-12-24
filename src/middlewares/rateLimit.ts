import { rateLimit } from "express-rate-limit";

const limitMessage = (message: string) => ({ success: false, message });

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: limitMessage("Too many login attempts. Try again in 15 minutes."),
});

export const checkoutLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: limitMessage("Too many checkout attempts. Please wait a few minutes."),
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: limitMessage("Too many requests. Please slow down."),
});
