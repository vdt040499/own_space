import "dotenv/config";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const env = process.env;

const shared = {
  resolve: {
    alias: {
      "@": root("./src"),
      "server-only": root("./test/server-only-stub.ts"),
    },
  },
};

export default defineConfig({
  test: {
    projects: [
      {
        ...shared,
        test: {
          name: "unit",
          environment: "node",
          include: [
            "src/**/*.test.ts",
            "test/**/*.test.ts",
            "scripts/**/*.test.ts",
          ],
          exclude: ["**/*.db.test.ts", "**/node_modules/**"],
        },
      },
      {
        ...shared,
        test: {
          name: "db",
          environment: "node",
          include: ["src/**/*.db.test.ts"],
          globalSetup: ["test/db-global-setup.ts"],
          fileParallelism: false,
          env: {
            // DB tests only ever see the test database.
            DATABASE_URL: env.TEST_DATABASE_URL ?? "",
            SESSION_SECRET: env.SESSION_SECRET ?? "x".repeat(32),
            APP_ORIGIN: env.APP_ORIGIN ?? "http://localhost:3000",
            NEXT_PUBLIC_CDN_URL:
              env.NEXT_PUBLIC_CDN_URL ?? "http://localhost:3000/dev-images",
            // DB tests never touch the owner's real storage.
            STORAGE_DRIVER: "local",
            VIDEO_DRIVER: "local",
          },
        },
      },
    ],
  },
});
