import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Not env(): env() throws when the variable is missing, which would break
    // `prisma generate` in CI where no database is configured.
    url: process.env.DATABASE_URL ?? "",
  },
});
