import { Worker } from "bullmq";
import pg from "pg";
import { extractDocumentText } from "./document-extraction.js";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const url = new URL(process.env.REDIS_URL ?? "redis://127.0.0.1:6379");
const connection = {
  host: url.hostname,
  port: Number(url.port || 6379),
  username: url.username || undefined,
  password: url.password || undefined,
  ...(url.protocol === "rediss:" ? { tls: {} } : {}),
};

const worker = new Worker(
  "document-text",
  async (job) => {
    if (job.name !== "EXTRACT_DOCUMENT_TEXT") {
      throw new Error(`Unexpected job type: ${job.name}`);
    }
    const result = await pool.query(
      `SELECT storage_path, original_filename
         FROM solicitation_documents WHERE id = $1`,
      [job.data.documentId],
    );
    if (result.rowCount === 0) {
      throw new Error(`Document ${job.data.documentId} does not exist`);
    }
    try {
      const extractedText = await extractDocumentText(
        result.rows[0].storage_path,
        result.rows[0].original_filename,
      );
      await pool.query(
        `UPDATE solicitation_documents
            SET extracted_text = $2, extraction_status = 'completed'
          WHERE id = $1`,
        [job.data.documentId, extractedText],
      );
    } catch (error) {
      await pool.query(
        `UPDATE solicitation_documents SET extraction_status = 'failed' WHERE id = $1`,
        [job.data.documentId],
      );
      throw error;
    }
  },
  { connection },
);

worker.on("failed", (job, error) => {
  console.error(`Document extraction job ${job?.id} failed:`, error);
});
worker.on("completed", (job) => {
  console.log(`Document extraction job ${job.id} completed`);
});

async function shutdown() {
  await worker.close();
  await pool.end();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
