import { CorsOptions } from "cors";
import { env } from "./env";

const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    // Allow tools without an Origin header (curl, Razorpay webhooks, health checks)
    if (!origin || env.clientUrls.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error("Not allowed by CORS"));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

export default corsOptions;
