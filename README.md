# Smart vendor alert filters MVP

This branch contains a minimal runnable vertical slice for PDF/DOCX/TXT full-text indexing and vendor alert filters. It uses PostgreSQL for solicitation and preference data, BullMQ/Redis for document extraction jobs, and a small browser UI for editing and previewing rules.

## Run locally

Requirements: Node.js 22.3+, PostgreSQL, and Redis.

1. Install packages with `npm install`.
2. Create a PostgreSQL database and set `DATABASE_URL`, for example `postgres://postgres:postgres@localhost:5432/bids`.
3. Apply the schema and sample data: `psql "$DATABASE_URL" -f schema.sql && psql "$DATABASE_URL" -f seed.sql`.
4. In one terminal run `npm run worker`; in another run `npm start`.
5. Open `http://localhost:3000`. The sample vendor ID is `demo-vendor`.

Set `REDIS_URL` to override the default `redis://127.0.0.1:6379`, `PORT` to override `3000`, or `UPLOAD_DIR` to change the local document storage path. Uploaded documents are capped at 20 MB.

## MVP behavior

- Uploading a PDF, DOCX, or TXT solicitation attachment creates an `EXTRACT_DOCUMENT_TEXT` BullMQ job. The worker extracts and whitespace-normalizes text into `solicitation_documents.extracted_text`; PostgreSQL maintains an English `tsvector` with a GIN index.
- Alert matching accepts commodity-code intersection or a matching include keyword across title, scope, and indexed document text. Any exclude keyword rejects the bid. Configured budget bounds are inclusive; bids without an estimated budget do not satisfy a configured bound.
- The UI supports include/exclude keyword chips, minimum/maximum budgets, save, and a preview of active solicitations. Exclusion chips are red.

The sample app deliberately omits authentication, cloud object storage, production-grade upload scanning, and email delivery. The included vendor ID is for local demonstration only.

Run the matching and PDF extraction tests with `npm test`.
