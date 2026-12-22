/** Suffix every test database name must end with, so a real database is never reset. */
export const TEST_DATABASE_SUFFIX = "_test";

/**
 * Returns the test database URL, or throws if it could be a real database.
 * The message names the problem only; it never includes the URL (password).
 *
 * @param url - Usually `process.env.TEST_DATABASE_URL`.
 * @throws When the URL is missing, unparsable, or its database name does not
 *   end in `_test`.
 */
export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Add it to .env (see .env.example).",
    );
  }
  let databaseName: string;
  try {
    databaseName = new URL(url).pathname.replace(/^\//, "");
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid URL.");
  }
  if (!databaseName.endsWith(TEST_DATABASE_SUFFIX)) {
    throw new Error(
      `TEST_DATABASE_URL must point at a database whose name ends in "${TEST_DATABASE_SUFFIX}" (got "${databaseName}"). Refusing to reset it.`,
    );
  }
  return url;
}
