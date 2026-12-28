import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

// Runs the real deploy scripts against a temporary "GitHub" and "server".
// docker, curl and flock are fakes that write down how they were called.

const DOMAIN = "secret-domain.example";
const APP_LOG_LINE = "app log with private data";
const TIMEOUT_MS = 60_000;

/** On Windows a plain `bash` can be WSL's, so take the one that ships with Git. */
function findBash(): string {
  if (process.platform !== "win32") return "bash";
  const gitCore = execFileSync("git", ["--exec-path"], { encoding: "utf8" });
  return path.resolve(gitCore.trim(), "../../../bin/bash.exe");
}

const FAKES = {
  docker: `#!/usr/bin/env bash
echo "tag=\${APP_IMAGE_TAG:-} $*" >> "$FAKE_DIR/docker.log"
case "$*" in
  *" build "*) [ ! -f "$FAKE_DIR/fail-build" ] ;;
  *" up "*) [ ! -f "$FAKE_DIR/fail-up" ] ;;
  *" logs "*) echo "${APP_LOG_LINE}" ;;
  "image ls "*) cat "$FAKE_DIR/images" 2> /dev/null || true ;;
  "image rm "*) [ ! -f "$FAKE_DIR/fail-rm" ] ;;
esac
`,
  curl: `#!/usr/bin/env bash
echo '{"status":"ok"}'
`,
  flock: `#!/usr/bin/env bash
[ ! -f "$FAKE_DIR/locked" ]
`,
};

// macOS has a different `sed -i`; the scripts only ever run on Linux.
describe.skipIf(process.platform === "darwin")(
  "deploy scripts",
  { timeout: TIMEOUT_MS },
  () => {
    const bash = findBash();
    let template: string;
    let root: string;
    let work: string;
    let server: string;
    let fakes: string;
    let env: NodeJS.ProcessEnv;

    const git = (cwd: string, ...args: string[]) =>
      execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();

    /** Commits files on the developer's side and pushes them to `branch`. */
    function push(files: Record<string, string>, branch = "main"): string {
      for (const [name, text] of Object.entries(files)) {
        const file = path.join(work, name);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, text);
      }
      git(work, "add", "-A");
      git(work, "commit", "-qm", "change");
      git(work, "push", "-q", "origin", `HEAD:${branch}`);
      return git(work, "rev-parse", "HEAD");
    }

    function run(
      script: string,
      args: string[] = [],
      extra: Record<string, string> = {},
    ) {
      // Git Bash puts its own folders first, so the fakes are added inside.
      const result = spawnSync(
        bash,
        [
          "-c",
          'cd "$FAKE_DIR" && PATH="$PWD:$PATH" && cd "$APP_DIR" && exec "$@"',
          "bash",
          `deploy/${script}`,
          ...args,
        ],
        { cwd: server, env: { ...env, ...extra }, encoding: "utf8" },
      );
      return { code: result.status, output: result.stdout + result.stderr };
    }

    const flag = (name: string, text = "") =>
      writeFileSync(path.join(fakes, name), text);
    /** What `docker image ls` answers: each tag with the day it was made. */
    const listImages = (days: Record<string, number>) =>
      flag(
        "images",
        Object.entries(days)
          .map(([tag, day]) => `2026-01-0${day} 09:00:00 +0000 UTC|${tag}\n`)
          .join(""),
      );
    const dockerCalls = () => {
      const log = path.join(fakes, "docker.log");
      return existsSync(log) ? readFileSync(log, "utf8") : "";
    };
    const liveTag = () =>
      /^APP_IMAGE_TAG=(.*)$/m.exec(
        readFileSync(path.join(server, ".env"), "utf8"),
      )?.[1];
    const short = (commit: string) => git(work, "rev-parse", "--short", commit);

    function useFolder(folder: string) {
      root = folder;
      work = path.join(root, "work");
      server = path.join(root, "server");
      fakes = path.join(root, "fakes");
      env = {
        ...process.env,
        GIT_CONFIG_GLOBAL: path.join(root, "gitconfig"),
        GIT_CONFIG_NOSYSTEM: "1",
        APP_DIR: server.replaceAll("\\", "/"),
        FAKE_DIR: fakes.replaceAll("\\", "/"),
        LOG_DIR: path.join(root, "logs").replaceAll("\\", "/"),
      };
      delete env.APP_IMAGE_TAG;
      delete env.SSH_ORIGINAL_COMMAND;
    }

    // Git is slow to start on Windows, so the repositories are made once and
    // each test gets a copy. The remotes are relative to survive that.
    beforeAll(() => {
      template = mkdtempSync(path.join(tmpdir(), "deploy-template-"));
      useFolder(template);
      writeFileSync(
        path.join(root, "gitconfig"),
        "[user]\n\tname = Test\n\temail = test@example.invalid\n[init]\n\tdefaultBranch = main\n",
      );
      mkdirSync(fakes);
      for (const [name, text] of Object.entries(FAKES)) {
        writeFileSync(path.join(fakes, name), text);
        chmodSync(path.join(fakes, name), 0o755);
      }

      git(root, "init", "-q", "--bare", "origin.git");
      git(root, "init", "-q", work);
      git(work, "remote", "add", "origin", "../origin.git");
      mkdirSync(path.join(work, "deploy"));
      for (const script of ["update.sh", "remote-update.sh"]) {
        const source = path.resolve("deploy", script);
        if (!existsSync(source)) continue;
        copyFileSync(source, path.join(work, "deploy", script));
        chmodSync(path.join(work, "deploy", script), 0o755);
      }
      const first = push({ ".gitignore": ".env\n", "app.txt": "1" });
      git(root, "clone", "-q", "origin.git", server);
      git(server, "remote", "set-url", "origin", "../origin.git");
      writeFileSync(
        path.join(server, ".env"),
        `DOMAIN=${DOMAIN}\nAPP_IMAGE_TAG=${short(first)}\n`,
      );
    });

    beforeEach(() => {
      useFolder(mkdtempSync(path.join(tmpdir(), "deploy-test-")));
      cpSync(template, root, { recursive: true });
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));
    afterAll(() => rmSync(template, { recursive: true, force: true }));

    describe("update.sh", () => {
      it("takes the newest main when no commit is given", () => {
        const newest = push({ "app.txt": "2" });
        const { code, output } = run("update.sh");
        expect(output).toContain("RESULT: deployed");
        expect(code).toBe(0);
        expect(liveTag()).toBe(short(newest));
      });

      it("deploys the given commit, not a newer one on main", () => {
        const tested = push({ "app.txt": "2" });
        push({ "app.txt": "3" });
        const { code, output } = run("update.sh", ["--commit", tested]);
        expect(output).toContain("RESULT: deployed");
        expect(code).toBe(0);
        expect(git(server, "rev-parse", "HEAD")).toBe(tested);
        expect(liveTag()).toBe(short(tested));
        expect(dockerCalls()).toMatch(
          new RegExp(`tag=${short(tested)} .* build app tools`),
        );
      });

      it("refuses a commit that is not on main", () => {
        const before = liveTag();
        const other = push({ "app.txt": "2" }, "feature");
        git(server, "fetch", "-q", "origin", "feature");
        const { code, output } = run("update.sh", ["--commit", other]);
        expect(code).not.toBe(0);
        expect(output).toContain("is not on main");
        expect(liveTag()).toBe(before);
        expect(dockerCalls()).toBe("");
      });

      it.each([[["--commit"]], [["--commit", "main"]], [["--other"]]])(
        "refuses the options %j",
        (args) => {
          const { code, output } = run("update.sh", args);
          expect(code).not.toBe(0);
          expect(output).toContain("STOP:");
          expect(dockerCalls()).toBe("");
        },
      );

      it("skips a commit older than the one on the server", () => {
        const older = push({ "app.txt": "2" });
        const newer = push({ "app.txt": "3" });
        run("update.sh", ["--commit", newer]);
        const { code, output } = run("update.sh", ["--commit", older]);
        expect(code).toBe(0);
        expect(output).toContain("RESULT: skipped");
        expect(liveTag()).toBe(short(newer));
      });

      it("builds the same commit again after a failed build", () => {
        const before = liveTag();
        const commit = push({ "app.txt": "2" });
        flag("fail-build");
        expect(run("update.sh", ["--commit", commit]).code).not.toBe(0);
        expect(liveTag()).toBe(before);

        rmSync(path.join(fakes, "fail-build"));
        const { code, output } = run("update.sh", ["--commit", commit]);
        expect(code).toBe(0);
        expect(output).toContain("RESULT: deployed");
        expect(liveTag()).toBe(short(commit));
      });

      it("stops when another update is running", () => {
        const commit = push({ "app.txt": "2" });
        flag("locked");
        const { code, output } = run("update.sh", ["--commit", commit]);
        expect(code).not.toBe(0);
        expect(output).toContain("another update is running");
        expect(dockerCalls()).toBe("");
      });

      it("does not build when only documents or CI files changed", () => {
        const commit = push({
          "notes.md": "x",
          ".github/workflows/a.yml": "x",
        });
        const { code, output } = run("update.sh", ["--commit", commit]);
        expect(code).toBe(0);
        expect(output).toContain("RESULT: unchanged");
        expect(dockerCalls()).not.toContain(" build ");
      });

      it("keeps the 3 newest images and the live one", () => {
        const commit = push({ "app.txt": "2" });
        const live = short(commit);
        listImages({ old2: 1, new1: 6, [live]: 2, new3: 4, old1: 3, new2: 5 });
        expect(run("update.sh", ["--commit", commit]).code).toBe(0);
        const removed = [
          ...dockerCalls().matchAll(/image rm own-space-app:(\S+)/g),
        ].map((match) => match[1]);
        expect(removed).toEqual(["old1", "old2"]);
        expect(dockerCalls()).toContain("image rm own-space-tools:old1");
      });

      it("still succeeds when old images cannot be removed", () => {
        const commit = push({ "app.txt": "2" });
        listImages({ a: 1, b: 2, c: 3, d: 4 });
        flag("fail-rm");
        const { code, output } = run("update.sh", ["--commit", commit]);
        expect(code).toBe(0);
        expect(output).toContain("RESULT: deployed");
      });
    });

    describe("remote-update.sh", () => {
      const remote = (command?: string) =>
        run(
          "remote-update.sh",
          [],
          command === undefined ? {} : { SSH_ORIGINAL_COMMAND: command },
        );
      const logs = () => {
        const dir = path.join(root, "logs");
        return existsSync(dir)
          ? readdirSync(dir).map((name) =>
              readFileSync(path.join(dir, name), "utf8"),
            )
          : [];
      };

      it.each([
        undefined,
        "",
        "bash",
        "main",
        "a".repeat(39),
        `${"a".repeat(40)}; id`,
        `${"a".repeat(40)}\nid`,
      ])("refuses the command %j", (command) => {
        const { code, output } = remote(command);
        expect(code).not.toBe(0);
        expect(output.trim()).toBe("REFUSED: send one full commit hash");
        expect(dockerCalls()).toBe("");
        expect(logs()).toEqual([]);
      });

      it("deploys, and tells only the result", () => {
        const commit = push({ "app.txt": "2" });
        const { code, output } = remote(commit);
        expect(code).toBe(0);
        expect(output.trim()).toBe(`OK: ${commit.slice(0, 7)} deployed`);
        expect(liveTag()).toBe(short(commit));
        expect(logs()).toHaveLength(1);
        expect(logs()[0]).toContain(DOMAIN);
      });

      it("fails without showing the log, and says where it is", () => {
        const commit = push({ "app.txt": "2" });
        flag("fail-up");
        const { code, output } = remote(commit);
        expect(code).not.toBe(0);
        expect(output).toMatch(/^FAILED: .*\.log/);
        expect(output).not.toContain(DOMAIN);
        expect(output).not.toContain(APP_LOG_LINE);
        expect(logs()[0]).toContain(APP_LOG_LINE);
      });
    });
  },
);
