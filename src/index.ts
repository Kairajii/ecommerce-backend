import app from "./app";
import connectDB from "./config/database";
import { env } from "./config/env";
import { startOrderExpiryJob } from "./tasks/orderExpiry";

const main = async () => {
  await connectDB();
  startOrderExpiryJob();

  app.listen(env.port, () => {
    console.log(`Server is running at port ${env.port}`);
  });
};

main().catch((err) => {
  console.error("Failed to start server", err);
  process.exit(1);
});
