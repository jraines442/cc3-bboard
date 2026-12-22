import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { attachSession, checkOrigin } from "./auth/sessions.js";
import { config } from "./config.js";
import { errorHandler, notFound } from "./http.js";
import { agencyRouter } from "./routes/agency.js";
import { authRouter } from "./routes/auth.js";
import { bidsRouter } from "./routes/bids.js";
import { boardRouter } from "./routes/board.js";
import { vendorRouter } from "./routes/vendor.js";

/** Builds the app without listening, so tests can drive it with supertest. */
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  const api = express.Router();
  api.use(
    rateLimit({
      windowMs: config.RATE_LIMIT_WINDOW_MINUTES * 60_000,
      limit: config.RATE_LIMIT_MAX,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Too many requests. Slow down and try again shortly." },
    }),
  );
  // For client clock-sync: countdowns and cutoffs follow the server's clock.
  api.get("/time", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ epochMs: Date.now() });
  });
  api.use(checkOrigin);
  api.use(attachSession);
  api.use("/auth", authRouter);
  api.use("/agency", agencyRouter);
  api.use(bidsRouter);
  api.use(boardRouter);
  api.use(vendorRouter);
  api.use((_req, _res, next) => next(notFound()));

  app.use("/api", api);
  app.use(errorHandler);
  return app;
}
