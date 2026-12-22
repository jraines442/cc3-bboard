import { hash } from "@node-rs/argon2";
import { PrismaClient } from "@prisma/client";
import { DEMO_ACCOUNTS, seedDemo } from "./seed-data";

// Prisma's config already loaded the repo-root .env before running this.
if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed demo data with NODE_ENV=production.");
  process.exit(1);
}

const password = process.env.SEED_DEMO_PASSWORD;
if (!password || password.length < 12) {
  console.error(
    "Set SEED_DEMO_PASSWORD (12+ characters) in .env before seeding.",
  );
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  const result = await seedDemo(prisma, { passwordHash: await hash(password) });
  console.info(`Seeded ${JSON.stringify(result)}`);
  console.info(
    `Demo logins (password from SEED_DEMO_PASSWORD): ${Object.values(DEMO_ACCOUNTS).join(", ")}`,
  );
} finally {
  await prisma.$disconnect();
}
