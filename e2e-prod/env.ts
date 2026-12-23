import type { Account } from "../e2e/support/accounts";

/**
 * Reads a setting for the production smoke tests from the shell. These
 * values are never kept in a file in the repo, so a missing one stops the
 * run with its name (never its value).
 */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} in the shell to run the production checks.`);
  }
  return value;
}

/** The live site's two accounts, from PROD_* shell variables. */
export function readProdAccounts(): { reader: Account; admin: Account } {
  return {
    reader: {
      email: requireEnv("PROD_READER_EMAIL"),
      password: requireEnv("PROD_READER_PASSWORD"),
    },
    admin: {
      email: requireEnv("PROD_ADMIN_EMAIL"),
      password: requireEnv("PROD_ADMIN_PASSWORD"),
    },
  };
}
