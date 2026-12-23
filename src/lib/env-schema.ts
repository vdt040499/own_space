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

/** Which video provider to use. `local` is for development and tests only. */
export const VIDEO_DRIVERS = ["local", "bunny"] as const;
export type VideoDriverName = (typeof VIDEO_DRIVERS)[number];

/** Variables that must be set when VIDEO_DRIVER is `bunny`. */
export const BUNNY_VARIABLES = [
  "BUNNY_LIBRARY_ID",
  "BUNNY_API_KEY",
  "BUNNY_WEBHOOK_SECRET",
  "BUNNY_TOKEN_KEY",
] as const;

const DEFAULT_VIDEO_RECHECK_SECONDS = 60;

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
 * Server environment. The B2 and Bunny values are needed only when their
 * driver is chosen.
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
    VIDEO_DRIVER: z.preprocess(
      emptyAsMissing,
      z
        .enum(VIDEO_DRIVERS, { error: "must be local or bunny" })
        .default("local"),
    ),
    BUNNY_LIBRARY_ID: optionalText,
    BUNNY_API_KEY: optionalText,
    BUNNY_WEBHOOK_SECRET: optionalText,
    BUNNY_TOKEN_KEY: optionalText,
    /** Shown on the terms page. Required in production. */
    CONTACT_EMAIL: z.preprocess(
      emptyAsMissing,
      z.email({ error: "must be an email address" }).optional(),
    ),
    /** How often stuck videos are checked against the provider. */
    VIDEO_RECHECK_SECONDS: z.preprocess(
      emptyAsMissing,
      z.coerce
        .number({ error: "must be a number" })
        .int()
        .min(1, { error: "must be at least 1" })
        .default(DEFAULT_VIDEO_RECHECK_SECONDS),
    ),
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_DRIVER === "local" && env.NODE_ENV === "production") {
      ctx.addIssue({
        code: "custom",
        path: ["STORAGE_DRIVER"],
        message: "must be b2 in production",
      });
    }
    if (env.VIDEO_DRIVER === "local" && env.NODE_ENV === "production") {
      ctx.addIssue({
        code: "custom",
        path: ["VIDEO_DRIVER"],
        message: "must be bunny in production",
      });
    }
    if (env.CONTACT_EMAIL === undefined && env.NODE_ENV === "production") {
      ctx.addIssue({
        code: "custom",
        path: ["CONTACT_EMAIL"],
        message: "is required in production",
      });
    }
    const require = (names: readonly (keyof typeof env)[], when: string) => {
      for (const name of names) {
        if (env[name] === undefined) {
          ctx.addIssue({
            code: "custom",
            path: [name],
            message: `is required when ${when}`,
          });
        }
      }
    };
    if (env.STORAGE_DRIVER === "b2") {
      require(B2_VARIABLES, "STORAGE_DRIVER is b2");
    }
    if (env.VIDEO_DRIVER === "bunny") {
      require(BUNNY_VARIABLES, "VIDEO_DRIVER is bunny");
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
