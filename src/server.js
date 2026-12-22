import { randomUUID } from "node:crypto";
import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import { Queue } from "bullmq";
import pg from "pg";
import { matchesAlert } from "./alert-rules.js";

const { Pool } = pg;
const root = path.dirname(fileURLToPath(import.meta.url));
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR ?? ".data/uploads");
const port = Number(process.env.PORT ?? 3000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const queue = new Queue("document-text", { connection: redisConnection() });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});
const app = express();

function redisConnection() {
  const url = new URL(process.env.REDIS_URL ?? "redis://127.0.0.1:6379");
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password || undefined,
    ...(url.protocol === "rediss:" ? { tls: {} } : {}),
  };
}

function normalizeKeywordArray(value, name) {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new Error(`${name} must be an array of strings`);
  }
  return [...new Set(value.map((entry) => entry.trim()).filter(Boolean))];
}

function normalizeBudget(value, name) {
  if (value === "" || value == null) return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`${name} must be a non-negative number`);
  }
  return amount;
}

async function getAlertData(vendorId) {
  const preferenceResult = await pool.query(
    `SELECT p.include_keywords, p.exclude_keywords, p.min_budget, p.max_budget,
            COALESCE(array_agg(DISTINCT vc.commodity_code)
              FILTER (WHERE vc.commodity_code IS NOT NULL), '{}') AS commodity_codes
       FROM vendor_alert_preferences p
       LEFT JOIN vendor_commodity_codes vc ON vc.vendor_id = p.vendor_id
      WHERE p.vendor_id = $1
      GROUP BY p.vendor_id`,
    [vendorId],
  );
  if (preferenceResult.rowCount === 0) return null;

  const bidsResult = await pool.query(
    `SELECT s.id, s.title, s.scope, s.estimated_budget,
            COALESCE(array_agg(DISTINCT sc.commodity_code)
              FILTER (WHERE sc.commodity_code IS NOT NULL), '{}') AS commodity_codes,
            COALESCE(string_agg(DISTINCT d.extracted_text, ' '), '') AS extracted_text
       FROM solicitations s
       LEFT JOIN solicitation_commodity_codes sc ON sc.solicitation_id = s.id
       LEFT JOIN solicitation_documents d ON d.solicitation_id = s.id
      WHERE s.status = 'active'
      GROUP BY s.id
      ORDER BY s.created_at DESC`,
  );

  const row = preferenceResult.rows[0];
  return {
    preference: {
      includeKeywords: row.include_keywords,
      excludeKeywords: row.exclude_keywords,
      minBudget: row.min_budget,
      maxBudget: row.max_budget,
      commodityCodes: row.commodity_codes,
    },
    bids: bidsResult.rows.map((bid) => ({
      id: bid.id,
      title: bid.title,
      scope: bid.scope,
      estimatedBudget: bid.estimated_budget,
      commodityCodes: bid.commodity_codes,
      extractedText: bid.extracted_text,
    })),
  };
}

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.resolve(root, "../public")));

app.get("/api/vendors/:vendorId/preferences", async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT include_keywords, exclude_keywords, min_budget, max_budget
         FROM vendor_alert_preferences WHERE vendor_id = $1`,
      [req.params.vendorId],
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Vendor not found" });
    const row = result.rows[0];
    return res.json({
      includeKeywords: row.include_keywords,
      excludeKeywords: row.exclude_keywords,
      minBudget: row.min_budget,
      maxBudget: row.max_budget,
    });
  } catch (error) {
    return next(error);
  }
});

app.put("/api/vendors/:vendorId/preferences", async (req, res, next) => {
  try {
    const includeKeywords = normalizeKeywordArray(req.body.includeKeywords ?? [], "includeKeywords");
    const excludeKeywords = normalizeKeywordArray(req.body.excludeKeywords ?? [], "excludeKeywords");
    const minBudget = normalizeBudget(req.body.minBudget, "minBudget");
    const maxBudget = normalizeBudget(req.body.maxBudget, "maxBudget");
    if (minBudget != null && maxBudget != null && minBudget > maxBudget) {
      return res.status(400).json({ error: "minBudget cannot exceed maxBudget" });
    }
    const result = await pool.query(
      `UPDATE vendor_alert_preferences
          SET include_keywords = $2, exclude_keywords = $3,
              min_budget = $4, max_budget = $5, updated_at = now()
        WHERE vendor_id = $1
        RETURNING include_keywords, exclude_keywords, min_budget, max_budget`,
      [req.params.vendorId, includeKeywords, excludeKeywords, minBudget, maxBudget],
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Vendor not found" });
    const row = result.rows[0];
    return res.json({
      includeKeywords: row.include_keywords,
      excludeKeywords: row.exclude_keywords,
      minBudget: row.min_budget,
      maxBudget: row.max_budget,
    });
  } catch (error) {
    if (error.message.includes("must be")) return res.status(400).json({ error: error.message });
    return next(error);
  }
});

app.post("/api/vendors/:vendorId/preview", async (req, res, next) => {
  try {
    const alertData = await getAlertData(req.params.vendorId);
    if (!alertData) return res.status(404).json({ error: "Vendor not found" });
    const matches = alertData.bids.filter((bid) =>
      matchesAlert(alertData.preference, bid),
    );
    return res.json({ count: matches.length, solicitations: matches });
  } catch (error) {
    return next(error);
  }
});

app.post(
  "/api/solicitations/:solicitationId/documents",
  upload.single("file"),
  async (req, res, next) => {
    let storedPath;
    try {
      if (!req.file) return res.status(400).json({ error: "A document file is required" });
      const extension = path.extname(req.file.originalname).toLocaleLowerCase();
      if (![".pdf", ".docx", ".txt"].includes(extension)) {
        return res.status(400).json({ error: "Only PDF, DOCX, and TXT files are supported" });
      }
      await mkdir(uploadDirectory, { recursive: true });
      storedPath = path.join(uploadDirectory, `${randomUUID()}${extension}`);
      await writeFile(storedPath, req.file.buffer, { flag: "wx" });
      const result = await pool.query(
        `INSERT INTO solicitation_documents
           (solicitation_id, original_filename, storage_path, extraction_status)
         VALUES ($1, $2, $3, 'queued') RETURNING id`,
        [req.params.solicitationId, path.basename(req.file.originalname), storedPath],
      );
      const documentId = result.rows[0].id;
      try {
        await queue.add("EXTRACT_DOCUMENT_TEXT", { documentId });
      } catch (error) {
        await pool.query("DELETE FROM solicitation_documents WHERE id = $1", [documentId]);
        throw error;
      }
      return res.status(202).json({ documentId, status: "queued" });
    } catch (error) {
      if (storedPath) await rm(storedPath, { force: true });
      return next(error);
    }
  },
);

app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({ error: error.message });
  }
  console.error(error);
  return res.status(500).json({ error: "Internal server error" });
});

const server = app.listen(port, () => {
  console.log(`Alert settings MVP listening on http://localhost:${port}`);
});

async function shutdown() {
  server.close();
  await queue.close();
  await pool.end();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
