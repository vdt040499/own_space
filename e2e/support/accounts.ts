import { readFileSync } from "node:fs";

export const AUTH_DIR = "e2e/.auth";
export const ACCOUNTS_FILE = `${AUTH_DIR}/accounts.json`;
export const READER_STATE = `${AUTH_DIR}/reader.json`;
export const ADMIN_STATE = `${AUTH_DIR}/admin.json`;
export const FIXTURES_DIR = `${AUTH_DIR}/fixtures`;
export const FIXTURE_PAGE_COUNT = 30;
export const LOGGED_OUT_STATE = { cookies: [], origins: [] };

export type Account = { email: string; password: string };
export type E2eAccounts = { reader: Account; admin: Account };

/** Accounts created by global setup, with random passwords for this run only. */
export function readE2eAccounts(): E2eAccounts {
  return JSON.parse(readFileSync(ACCOUNTS_FILE, "utf8")) as E2eAccounts;
}
