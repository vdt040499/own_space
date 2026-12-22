/**
 * Runs once when the Next.js server starts. Loading the env module here makes
 * a missing or invalid variable stop startup instead of failing on first use.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("@/server/env");
  }
}
