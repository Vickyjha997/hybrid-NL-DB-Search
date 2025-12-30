import dotenv from "dotenv";
dotenv.config();

import express from "express";
import hybridRouter from "./src/hybrid/hybridRouter.js";
import cors from "cors";

// Optional: Uncomment to enable automatic semantic indexing scheduler
// This will run semantic indexing at 5 AM IST daily
// import { startSemanticIndexingScheduler } from "./cron/semanticIndexingScheduler.js";

const app = express();
app.use(express.json());
app.use(cors({ origin: "*" }));

// Register the hybrid search API
app.use("/api", hybridRouter);

app.get("/", (req, res) => {
  res.send("Hybrid backend is running!");
});

// Optional: Start semantic indexing scheduler
// Uncomment the line below to enable automatic daily indexing at 5 AM IST
// startSemanticIndexingScheduler();

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
