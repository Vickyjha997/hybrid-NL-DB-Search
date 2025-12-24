import dotenv from "dotenv";
dotenv.config();

import express from "express";
import hybridRouter from "./src/hybrid/hybridRouter.js";
import cors from "cors";


const app = express();
app.use(express.json());
app.use(cors({ origin: "*" }));

// Register the hybrid search API
app.use("/api", hybridRouter);

app.get("/", (req, res) => {
  res.send("Hybrid backend is running!");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
