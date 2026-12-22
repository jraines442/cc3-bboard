import "dotenv/config";
import cors from "cors";
import express from "express";
import { z } from "zod";
import { boardRouter } from "./routes/board.js";

const config = z
  .object({
    API_PORT: z.coerce.number().int().positive().default(3000),
    WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  })
  .parse(process.env);

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: config.WEB_ORIGIN }));
app.use(express.json());

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.use("/api", boardRouter);

app.listen(config.API_PORT, "0.0.0.0", () => {
  console.info(`API listening on port ${config.API_PORT}`);
});
