import "dotenv/config";

const required = (key: string): string => {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 8080,
  dbUri: required("DB_URI"),
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "8h",
  clientUrls: (process.env.CLIENT_URLS || "http://localhost:3000")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean),
  razorpay: {
    keyId: required("RAZORPAY_KEY_ID"),
    keySecret: required("RAZORPAY_KEY_SECRET"),
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
  },
  // Optional. Some routers/ISPs refuse the SRV lookup that mongodb+srv:// needs
  // (querySrv ECONNREFUSED). Setting e.g. 8.8.8.8,1.1.1.1 works around it.
  dnsServers: (process.env.DNS_SERVERS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  // Set when the API sits behind a proxy/CDN and the image links must use another origin
  publicUrl: (process.env.PUBLIC_URL || "").replace(/\/+$/, ""),
  orderHoldMinutes: Number(process.env.ORDER_HOLD_MINUTES) || 15,
};

// The assignment is test mode only. Refuse to boot with live keys so a
// real card can never be charged by accident.
if (!env.razorpay.keyId.startsWith("rzp_test_")) {
  throw new Error("RAZORPAY_KEY_ID must be a test key (rzp_test_...). Live keys are not allowed.");
}

export const isProd = env.nodeEnv === "production";
