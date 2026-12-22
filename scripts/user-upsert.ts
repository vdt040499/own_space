import "dotenv/config";
import { parseArgs } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { userUpsertInput } from "../src/lib/auth-schemas";
import { upsertUser } from "../src/server/auth/users";
import { readPassword } from "./read-password";

const USAGE =
  "Usage: pnpm user:upsert --role ADMIN|READER --email <email> --name <name> [--allow-production]";

/** Creates or updates an account. The password is read from stdin or a hidden prompt. */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      role: { type: "string" },
      email: { type: "string" },
      name: { type: "string" },
      "allow-production": { type: "boolean", default: false },
    },
  });

  if (process.env.NODE_ENV === "production" && !values["allow-production"]) {
    throw new Error(
      "Refusing to run in production without --allow-production.",
    );
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set.");

  const password = await readPassword();
  const parsed = userUpsertInput.safeParse({ ...values, password });
  if (!parsed.success) {
    // Report which fields are wrong, never their values (one is a password).
    const fields = [
      ...new Set(parsed.error.issues.map((i) => i.path.join("."))),
    ];
    throw new Error(
      `Invalid input: ${fields.join(", ")} (password needs 12+ characters).\n${USAGE}`,
    );
  }

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const result = await upsertUser(parsed.data, db);
    console.log(
      `${result.created ? "Created" : "Updated"} ${parsed.data.role} ${parsed.data.email}`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unexpected error.");
  process.exit(1);
});
