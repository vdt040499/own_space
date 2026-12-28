"use client";

import {
  FlipHorizontal2,
  RotateCcw,
  RotateCw,
  type LucideIcon,
} from "lucide-react";
import {
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ERROR_CLASS } from "@/components/form-styles";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";
import {
  FILTER_NAMES,
  filterOf,
  FILTERS,
  fitCrop,
  isSameEdit,
  isUnedited,
  MAX_ANGLE,
  mirror,
  NO_EDIT,
  TONE_MAX,
  TONE_SLIDERS,
  turn,
  type PhotoEdit,
} from "@/lib/photo-edit";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { CropFrame } from "./crop-frame";
import { PhotoPreview, turnedSize } from "./photo-preview";

const text = messages.admin.photos.editor;

const TOOLS = ["crop", "filters", "adjust"] as const;
type Tool = (typeof TOOLS)[number];

/** Width divided by height. The original's own shape depends on the photo. */
const SHAPES = {
  free: null,
  original: null,
  square: 1,
  landscape: 4 / 3,
  portrait: 3 / 4,
  wide: 16 / 9,
  tall: 9 / 16,
} as const;
type Shape = keyof typeof SHAPES;
const SHAPE_NAMES = Object.keys(SHAPES) as Shape[];
/** A crop that is turned has the shape with its sides swapped. */
const TURNED_SHAPE: Record<Shape, Shape> = {
  free: "free",
  original: "original",
  square: "square",
  landscape: "portrait",
  portrait: "landscape",
  wide: "tall",
  tall: "wide",
};

/** Loads the unedited picture. `null` while loading. */
function useSource(photoId: string): HTMLImageElement | "failed" | null {
  const [source, setSource] = useState<HTMLImageElement | "failed" | null>(
    null,
  );
  useEffect(() => {
    let current = true;
    const image = new Image();
    image.onload = () => current && setSource(image);
    image.onerror = () => current && setSource("failed");
    image.src = routes.admin.photoSource(photoId);
    return () => {
      current = false;
    };
  }, [photoId]);
  return source;
}

function Choice({
  pressed,
  ...props
}: { pressed: boolean } & React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      size="lg"
      variant={pressed ? "default" : "outline"}
      aria-pressed={pressed}
      {...props}
    />
  );
}

function IconButton({
  Icon,
  children,
  ...props
}: { Icon: LucideIcon } & React.ComponentProps<typeof Button>) {
  return (
    <Button type="button" size="lg" variant="outline" {...props}>
      <Icon aria-hidden="true" />
      {children}
    </Button>
  );
}

function Slider({
  label,
  unit = "",
  ...props
}: {
  label: string;
  unit?: string;
  value: number;
} & React.ComponentProps<"input">) {
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-24 shrink-0">{label}</span>
      <input
        type="range"
        className="h-10 min-w-0 flex-1 accent-primary"
        {...props}
      />
      <span className="w-11 shrink-0 text-right text-muted-foreground tabular-nums">
        {props.value}
        {unit}
      </span>
    </label>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-2">
    {children}
  </div>
);

/**
 * Edits one photo over the whole screen. Nothing is saved until "Save", and
 * then only the settings are sent: the server makes the new files.
 *
 * Rendered at the end of the page, because the full-screen viewer behind it
 * switches off everything that was on the page when it opened.
 */
export function PhotoEditor({
  photoId,
  saved,
  onSave,
  onClosed,
}: {
  photoId: string;
  /** The settings of its last edit. */
  saved: PhotoEdit | null;
  onSave: (edit: PhotoEdit) => Promise<ActionResult<unknown>>;
  onClosed: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const source = useSource(photoId);
  const image = source === "failed" ? null : source;
  /** What it was when the editor opened, also if the page refreshes. */
  const [first] = useState(saved ?? NO_EDIT);
  const [edit, setEdit] = useState(first);
  const [tool, setTool] = useState<Tool>("crop");
  const [shape, setShape] = useState<Shape>("free");
  const [before, setBefore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = !isSameEdit(edit, first);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  function cancel() {
    if (saving) return;
    if (changed && !window.confirm(text.confirmDiscard)) return;
    dialog.current?.close();
  }

  async function save() {
    setSaving(true);
    setError(null);
    const result = await onSave(edit).catch(() => null);
    if (result?.ok) return dialog.current?.close();
    setSaving(false);
    setError(messages.admin.errors[result?.error ?? "unexpected"]);
  }

  /** A crop shape as fractions of the picture, which has a shape of its own. */
  function fractions(name: Shape): number | null {
    if (name === "original") return 1;
    const wanted = SHAPES[name];
    if (!image || wanted === null) return null;
    const [width, height] = turnedSize(image, edit.turns);
    return wanted / (width / height);
  }

  function turnTo(side: "left" | "right") {
    setEdit((now) => turn(now, side));
    setShape(TURNED_SHAPE[shape]);
  }

  function chooseShape(name: Shape) {
    setShape(name);
    const wanted = fractions(name);
    if (wanted === null) return;
    setEdit((now) => ({ ...now, crop: fitCrop(now.crop, wanted) }));
  }

  const cropping = tool === "crop";
  // Drawing takes longer than moving a slider, so the slider goes first.
  const shown = useDeferredValue(edit);
  const tone = before && !cropping ? NO_EDIT.tone : shown.tone;
  const crop = cropping ? NO_EDIT.crop : shown.crop;
  const { mirrored, turns, angle } = shown;

  return createPortal(
    <dialog
      ref={dialog}
      aria-label={text.title}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      onClose={onClosed}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto overscroll-contain bg-background text-foreground"
    >
      <div className="flex min-h-full flex-col">
        <div className="flex items-center gap-2 border-b border-border p-2 md:px-4">
          <Button
            type="button"
            size="lg"
            variant="ghost"
            disabled={saving}
            onClick={cancel}
          >
            {text.cancel}
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-center font-heading text-base font-medium">
            {text.title}
          </h2>
          <Button
            type="button"
            size="lg"
            disabled={!image || !changed || saving}
            onClick={() => void save()}
          >
            {saving ? text.saving : text.save}
          </Button>
        </div>
        {error ? (
          <p role="alert" className={`${ERROR_CLASS} px-4 pt-3 text-center`}>
            {error}
          </p>
        ) : null}

        <div className="flex flex-1 flex-col md:flex-row">
          <div className="flex min-h-[40dvh] min-w-0 flex-1 items-center justify-center bg-black p-6">
            {image ? (
              <div className="relative">
                <PhotoPreview
                  image={image}
                  mirrored={mirrored}
                  turns={turns}
                  angle={angle}
                  crop={crop}
                  tone={tone}
                />
                {cropping ? (
                  <CropFrame
                    crop={edit.crop}
                    shape={fractions(shape)}
                    onChange={(next) =>
                      setEdit((now) => ({ ...now, crop: next }))
                    }
                  />
                ) : null}
              </div>
            ) : source === "failed" ? (
              <p role="alert" className={ERROR_CLASS}>
                {text.unreadable}
              </p>
            ) : (
              <p role="status" className="text-sm text-muted-foreground">
                {text.loading}
              </p>
            )}
          </div>

          <fieldset
            disabled={!image || saving}
            className="flex flex-col gap-3 p-4 md:w-96 md:border-l md:border-border"
          >
            <div
              role="group"
              aria-label={text.tools}
              className="grid grid-cols-3 gap-2"
            >
              {TOOLS.map((name) => (
                <Choice
                  key={name}
                  pressed={tool === name}
                  onClick={() => setTool(name)}
                >
                  {text[name]}
                </Choice>
              ))}
            </div>

            {tool === "crop" ? (
              <>
                <Row label={text.crop}>
                  <IconButton Icon={RotateCcw} onClick={() => turnTo("left")}>
                    {text.turnLeft}
                  </IconButton>
                  <IconButton Icon={RotateCw} onClick={() => turnTo("right")}>
                    {text.turnRight}
                  </IconButton>
                  <IconButton
                    Icon={FlipHorizontal2}
                    onClick={() => setEdit(mirror)}
                  >
                    {text.mirror}
                  </IconButton>
                </Row>
                <Row label={text.shape}>
                  {SHAPE_NAMES.map((name) => (
                    <Choice
                      key={name}
                      pressed={shape === name}
                      onClick={() => chooseShape(name)}
                    >
                      {text.shapes[name]}
                    </Choice>
                  ))}
                </Row>
                <Slider
                  label={text.straighten}
                  unit="°"
                  min={-MAX_ANGLE}
                  max={MAX_ANGLE}
                  step={0.5}
                  value={edit.angle}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setEdit((now) => ({ ...now, angle: next }));
                  }}
                />
              </>
            ) : null}

            {tool === "filters" ? (
              <Row label={text.filters}>
                {FILTER_NAMES.map((name) => (
                  <Choice
                    key={name}
                    pressed={filterOf(edit.tone) === name}
                    onClick={() =>
                      setEdit((now) => ({ ...now, tone: FILTERS[name] }))
                    }
                  >
                    {text.filterNames[name]}
                  </Choice>
                ))}
              </Row>
            ) : null}

            {tool === "adjust" ? (
              <div className="flex flex-col">
                {TONE_SLIDERS.map(({ name, min }) => (
                  <Slider
                    key={name}
                    label={text.tones[name]}
                    min={min}
                    max={TONE_MAX}
                    step={1}
                    value={edit.tone[name]}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setEdit((now) => ({
                        ...now,
                        tone: { ...now.tone, [name]: next },
                      }));
                    }}
                  />
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              {cropping ? null : (
                <Choice pressed={before} onClick={() => setBefore(!before)}>
                  {text.before}
                </Choice>
              )}
              <Button
                type="button"
                size="lg"
                variant="outline"
                disabled={isUnedited(edit)}
                onClick={() => {
                  setEdit(NO_EDIT);
                  setShape("free");
                  setBefore(false);
                }}
              >
                {text.reset}
              </Button>
            </div>
            {saved && isUnedited(edit) ? (
              <p className="text-sm text-muted-foreground">{text.resetHint}</p>
            ) : null}
          </fieldset>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
