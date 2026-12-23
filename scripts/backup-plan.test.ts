import { describe, expect, it } from "vitest";
import { planBackupUpload } from "./backup-plan";

const SECRET = "backup-secret-value-123";

const env = {
  B2_ENDPOINT: "https://s3.us-west-004.backblazeb2.com",
  B2_REGION: "us-west-004",
  B2_PUBLIC_BUCKET: "own-space-public",
  B2_BACKUP_BUCKET: "own-space-backups",
  B2_BACKUP_KEY_ID: "key-id-456",
  B2_BACKUP_APPLICATION_KEY: SECRET,
};

describe("planBackupUpload", () => {
  it("builds the key from the dump's time", () => {
    expect(planBackupUpload(env, "/backups/2026-12-24T0300.dump")).toEqual({
      bucket: "own-space-backups",
      key: "db/2026-12-24T0300.dump",
      url: "https://s3.us-west-004.backblazeb2.com/own-space-backups/db/2026-12-24T0300.dump",
    });
  });

  it("refuses the public bucket", () => {
    expect(() =>
      planBackupUpload(
        { ...env, B2_BACKUP_BUCKET: env.B2_PUBLIC_BUCKET },
        "2026-12-24T0300.dump",
      ),
    ).toThrow(/public bucket/);
  });

  it("refuses when the backup bucket or key is missing", () => {
    for (const name of [
      "B2_BACKUP_BUCKET",
      "B2_BACKUP_KEY_ID",
      "B2_BACKUP_APPLICATION_KEY",
      "B2_ENDPOINT",
      "B2_REGION",
    ] as const) {
      expect(() =>
        planBackupUpload({ ...env, [name]: "" }, "2026-12-24T0300.dump"),
      ).toThrow(name);
    }
  });

  it("refuses a file that is not a dump named by its time", () => {
    expect(() => planBackupUpload(env, "notes.txt")).toThrow(/file name/);
    expect(() => planBackupUpload(env, "../2026-12-24T0300.dump.sh")).toThrow(
      /file name/,
    );
  });

  it("error messages never contain the key values", () => {
    const failures = [
      () =>
        planBackupUpload(
          { ...env, B2_BACKUP_BUCKET: env.B2_PUBLIC_BUCKET },
          "2026-12-24T0300.dump",
        ),
      () => planBackupUpload({ ...env, B2_ENDPOINT: "" }, "x.txt"),
    ];
    for (const fail of failures) {
      try {
        fail();
        expect.fail("expected a throw");
      } catch (error) {
        const message = (error as Error).message;
        expect(message).not.toContain(SECRET);
        expect(message).not.toContain(env.B2_BACKUP_KEY_ID);
      }
    }
  });
});
