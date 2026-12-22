import express from "express";
import { uploadErrorHandler } from "./uploads/router.js";
import multipartUploads from "./uploads/router.js";

export const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.get("/api/time", (_request, response) => {
  const now = new Date();
  response.setHeader("Cache-Control", "no-store");
  response.json({ serverTimeUtc: now.toISOString(), epochMs: now.getTime() });
});
app.use("/api/uploads/multipart", multipartUploads);
app.use(uploadErrorHandler);
app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
});
