# Municipal Bid Board

Open-source scaffolding for a self-hosted municipal procurement and public bid board.
The initial increment establishes the application workspaces, local infrastructure,
and relational data model; procurement workflows are not implemented yet.

## Local development

1. Copy `.env.example` to `.env`.
2. Run `docker compose up --build`.
3. Open the web app at <http://localhost:5173>, the API health endpoint at
   <http://localhost:3000/health>, and the MinIO console at <http://localhost:9001>.

The database schema is in `packages/database/prisma/schema.prisma`. From the
repository root, use `npm run db:validate` to validate it and `npm run db:generate`
to generate the Prisma client. Local Postgres, Redis, and MinIO data are persisted
in Docker volumes.

## Workspaces

- `apps/web`: React + TypeScript + Vite frontend
- `apps/api`: Express + TypeScript API foundation
- `packages/database`: Prisma schema and generated database client
