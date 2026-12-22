import "dotenv/config";
import { resetTestDatabase } from "./reset-test-database";

/** Vitest `db` project: start every run from a freshly migrated test database. */
export default async function setup(): Promise<void> {
  await resetTestDatabase();
}
