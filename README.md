# Direct multipart bid uploads

This repository contains the server-synced bid cutoff clock and direct-to-S3 multipart upload flow. The API issues presigned part URLs; file bytes never pass through the API. Files are stored under a private S3-compatible bucket and are recorded as submission metadata only after the completed object's SHA-256 checksum matches the vendor's checksum.

## Local setup

1. Install Node.js 20.19+ and PostgreSQL; create a private S3-compatible bucket (MinIO is supported).
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, a random `JWT_SECRET` of at least 32 bytes, and the MinIO/S3 endpoint and credentials.
3. Run `npm install`, `npm run db:generate`, and `npm run db:migrate`.
4. Start the API with `npm run dev:api` and the React app with `npm run dev`.

The authenticated API requires existing JWTs with `sub` and `role` claims; only `role: "vendor"` may initiate bid uploads. The solicitation table must be populated by the host application's procurement workflow. The S3 bucket must remain private and allow browser `PUT` from the web application's origin, including exposing the `ETag` response header. Do not expose bucket credentials to browsers.

## Upload and cutoff behavior

- `GET /api/time` returns UTC server time with `Cache-Control: no-store`; the countdown estimates one-way latency from request/response midpoint.
- `POST /api/uploads/multipart/init` checks the vendor role and the solicitation deadline using server time. The deadline check is exclusive: an init at or after `dueDate` is rejected with `403`.
- The init response binds a five-minute-after-cutoff JWT grace window token to the user, solicitation, and upload. `sign-part` and `complete` require that token. Parts are 10 MiB and are uploaded directly to storage.
- `complete` validates all part ETags, completes the object, computes its SHA-256 checksum while streaming the object from storage, compares it with the vendor-provided checksum, then transactionally records the file metadata.

The React upload widget shows per-file progress, pauses by aborting the current part, retries transient part upload failures, and resumes from the last completed part. The browser computes the final checksum before completion. A deployment should use HTTPS and configure its MinIO CORS policy to allow the app origin, `PUT`, and the `ETag` response header.

Run `npm test` for deadline and grace-window unit tests; `npm run build` type-checks and builds the frontend.
