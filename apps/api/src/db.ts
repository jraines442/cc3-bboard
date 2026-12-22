import { PrismaClient } from "@prisma/client";
import { config } from "./config.js";

export const prisma = new PrismaClient({
  datasourceUrl: config.DATABASE_URL,
  log: config.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
});

export type Db = typeof prisma;
