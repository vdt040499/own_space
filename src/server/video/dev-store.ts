import "server-only";
import { resolve } from "node:path";
import { createLocalVideoStore } from "./local-driver";

/** Folder (relative to the project) the `local` video driver writes to. */
export const LOCAL_VIDEO_DIR = ".dev-video";

export const devVideoStore = () =>
  createLocalVideoStore(
    resolve(/*turbopackIgnore: true*/ process.cwd(), LOCAL_VIDEO_DIR),
  );
