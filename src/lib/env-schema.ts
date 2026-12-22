import { z } from "zod";

/** Minimum length for SESSION_SECRET, so session cookies cannot be brute-forced. */
export const MIN_SESSION_SECRET_LENGTH = 32;

/** Treats "" (as copied from .env.example) the same as a missing variable. */
const emptyAsMissing = (value: unknown) => (value === "" ? undefined : value);

const required = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyAsMissing, schema);

/**
 * Server environment required in the current phase. B2 and Bunny variables
 * are added in the phases that use them (4 and 5).
 */
export const serverEnvSchema = z.object({
  DATABASE_URL: required(z.url({ error: "must be a valid URL" })),
  SESSION_SECRET: required(
    z.string({ error: "is required" }).min(MIN_SESSION_SECRET_LENGTH, {
      error: `must be at least ${MIN_SESSION_SECRET_LENGTH} characters`,
    }),
  ),
  APP_ORIGIN: required(z.url({ error: "must be a valid URL" })),
  /** Base URL of the image CDN (or the dev image route). Not a secret. */
  NEXT_PUBLIC_CDN_URL: required(z.url({ error: "must be a valid URL" })),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Thrown when one or more environment variables are missing or invalid. */
export class EnvValidationError extends Error {
  readonly variables: string[];

  constructor(problems: ReadonlyArray<{ variable: string; reason: string }>) {
    const variables = [...new Set(problems.map((p) => p.variable))];
    const details = problems.map((p) => `  - ${p.variable}: ${p.reason}`);
    super(
      [
        `Invalid environment variables: ${variables.join(", ")}`,
        ...details,
      ].join("\n"),
    );
    this.name = "EnvValidationError";
    this.variables = variables;
  }
}

/**
 * Validates the server environment and returns only the known variables.
 *
 * @param source - Usually `process.env`. Unknown keys are ignored.
 * @returns The typed environment.
 * @throws {EnvValidationError} Listing every missing or invalid variable at
 *   once. The message names variables and reasons only, never their values,
 *   because values may be secrets.
 */
export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const result = serverEnvSchema.safeParse(source);
  if (result.success) return result.data;

  throw new EnvValidationError(
    result.error.issues.map((issue) => ({
      variable: String(issue.path[0]),
      reason: issue.code === "invalid_type" ? "is required" : issue.message,
    })),
  );
}
