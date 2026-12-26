"use client";

import { useEffect, useState } from "react";
import { ERROR_CLASS } from "@/components/form-styles";
import { routes } from "@/lib/routes";
import { STILLS_FORM } from "@/lib/video-stills";
import { messages } from "@/messages/en";
import { FramePicker } from "./frame-picker";

const texts = messages.admin.cover;

type Loaded = { stills: { file: File; url: string }[]; hasFile: boolean };

async function load(titleId: string, signal: AbortSignal): Promise<Loaded> {
  const response = await fetch(routes.admin.stills(titleId), { signal });
  if (!response.ok) throw new Error(`stills answered ${response.status}`);
  const form = await response.formData();
  return {
    stills: form
      .getAll(STILLS_FORM.still)
      .filter((entry) => entry instanceof File)
      .map((file) => ({ file, url: URL.createObjectURL(file) })),
    hasFile: form.has(STILLS_FORM.hasFile),
  };
}

/** The pictures of a video to make a cover from: the provider's, or any second. */
export function VideoPictures({
  titleId,
  onPick,
}: {
  titleId: string;
  onPick: (picture: File) => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | "failed" | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    let urls: string[] = [];
    load(titleId, abort.signal).then(
      (found) => {
        urls = found.stills.map(({ url }) => url);
        if (abort.signal.aborted) urls.forEach(URL.revokeObjectURL);
        else setLoaded(found);
      },
      () => {
        if (!abort.signal.aborted) setLoaded("failed");
      },
    );
    return () => {
      abort.abort();
      urls.forEach(URL.revokeObjectURL);
    };
  }, [titleId]);

  if (loaded === "failed") {
    return (
      <p role="alert" className={ERROR_CLASS}>
        {texts.stillsFailed}
      </p>
    );
  }
  if (!loaded) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {texts.loadingStills}
      </p>
    );
  }
  const { stills, hasFile } = loaded;
  return (
    <div className="flex flex-col gap-6">
      {stills.length === 0 ? (
        <p className="text-sm text-muted-foreground">{texts.noStills}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {stills.map(({ file, url }, i) => (
            <li key={url}>
              <button
                type="button"
                onClick={() => onPick(file)}
                className="flex w-full flex-col gap-1 rounded-md text-left text-sm hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {/* A file in this browser: there is nothing for next/image to do. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt=""
                  className="aspect-video w-full rounded-md bg-black object-contain"
                />
                {i === 0 ? texts.defaultStill : `${texts.still} ${i + 1}`}
              </button>
            </li>
          ))}
        </ul>
      )}
      {hasFile ? (
        <section className="flex flex-col gap-3">
          <h3 className="font-medium">{texts.second}</h3>
          <FramePicker src={routes.admin.videoFile(titleId)} onPick={onPick} />
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">{texts.noFile}</p>
      )}
    </div>
  );
}
