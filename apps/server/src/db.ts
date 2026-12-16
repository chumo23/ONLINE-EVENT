import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");

/** The one Prisma client of the process (PostgreSQL through the pg driver adapter). */
export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
