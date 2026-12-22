import { z } from "zod";

/** Minimum length for SESSION_SECRET, so session cookies cannot be brute-forced. */
export const MIN_SESSION_SECRET_LENGTH = 32;

/** Treats "" (as copied from .env.example) the same as a missing variable. */
const emptyAsMissing = (value: unknown) => (value === "" ? undefined : value);

const required = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyAsMissing, schema);

/** Where files are stored. `local` is for development and tests only. */
export const STORAGE_DRIVERS = ["local", "b2"] as const;
export type StorageDriverName = (typeof STORAGE_DRIVERS)[number];

/** Variables that must be set when STORAGE_DRIVER is `b2`. */
export const B2_VARIABLES = [
  "B2_ENDPOINT",
  "B2_REGION",
  "B2_KEY_ID",
  "B2_APPLICATION_KEY",
  "B2_PRIVATE_BUCKET",
  "B2_PUBLIC_BUCKET",
] as const;

const optionalText = z.preprocess(emptyAsMissing, z.string().optional());

/**
 * Server environment required in the current phase. Bunny variables are
 * added in the phase that uses them (5).
 */
export const serverEnvSchema = z
  .object({
    DATABASE_URL: required(z.url({ error: "must be a valid URL" })),
    SESSION_SECRET: required(
      z.string({ error: "is required" }).min(MIN_SESSION_SECRET_LENGTH, {
        error: `must be at least ${MIN_SESSION_SECRET_LENGTH} characters`,
      }),
    ),
    APP_ORIGIN: required(z.url({ error: "must be a valid URL" })),
    /** Base URL of the image CDN (or the dev image route). Not a secret. */
    NEXT_PUBLIC_CDN_URL: required(z.url({ error: "must be a valid URL" })),
    NODE_ENV: optionalText,
    STORAGE_DRIVER: z.preprocess(
      emptyAsMissing,
      z
        .enum(STORAGE_DRIVERS, { error: "must be local or b2" })
        .default("local"),
    ),
    B2_ENDPOINT: z.preprocess(
      emptyAsMissing,
      z.url({ error: "must be a valid URL" }).optional(),
    ),
    B2_REGION: optionalText,
    B2_KEY_ID: optionalText,
    B2_APPLICATION_KEY: optionalText,
    B2_PRIVATE_BUCKET: optionalText,
    B2_PUBLIC_BUCKET: optionalText,
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_DRIVER === "local" && env.NODE_ENV === "production") {
      ctx.addIssue({
        code: "custom",
        path: ["STORAGE_DRIVER"],
        message: "must be b2 in production",
      });
    }
    if (env.STORAGE_DRIVER !== "b2") return;
    for (const name of B2_VARIABLES) {
      if (env[name] === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [name],
          message: "is required when STORAGE_DRIVER is b2",
        });
      }
    }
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
