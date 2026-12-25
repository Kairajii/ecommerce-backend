import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import morgan from "morgan";
import { env, isProd } from "./config/env";
import corsOptions from "./config/corsOptions";
import { apiLimiter, notFound, serverError } from "./middlewares";
import { razorpayWebhook, serveImage, UPLOAD_DIR } from "./controllers";
import { authRoutes, storeRoutes, adminRoutes } from "./routes";

const app = express();

// Behind a host's proxy (Render, Railway...) req.ip is the real client for rate limits
app.set("trust proxy", 1);

app.use(helmet());
app.use(cors(corsOptions));
app.use(compression());
if (!isProd) app.use(morgan("dev"));

// Webhook must read the raw body, so it is mounted BEFORE express.json()
app.post("/api/payments/webhook", express.raw({ type: "application/json" }), razorpayWebhook);

app.use(express.json({ limit: "100kb" }));
app.use("/api", apiLimiter);

// Uploaded product photos. The storefront and admin run on other origins, so helmet's
// same-origin resource policy is relaxed for this folder only.
app.use("/uploads", (_req, res, next) => {
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  next();
});
app.get("/uploads/:file", (req, res, next) => serveImage(req, res, next).catch(next));
app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "7d", immutable: true, index: false, dotfiles: "deny" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", env: env.nodeEnv });
});

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", storeRoutes);

app.use(notFound);
app.use(serverError);

export default app;
