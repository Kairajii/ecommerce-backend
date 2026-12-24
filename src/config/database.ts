import dns from "dns";
import mongoose from "mongoose";
import { env } from "./env";

const connectDB = async () => {
  if (env.dnsServers.length) {
    dns.setServers(env.dnsServers);
  }
  await mongoose.connect(env.dbUri);
  console.log("Database connected successfully");
};

export default connectDB;
