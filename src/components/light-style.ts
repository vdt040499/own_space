import type { CSSProperties } from "react";
import type { CoverLight } from "@/lib/cover-light";

/** Hands a title's light to the class `cover-light`. */
export function lightStyle(
  light: CoverLight | null | undefined,
): CSSProperties | undefined {
  if (!light) return undefined;
  const [left, right, ground] = light;
  return {
    "--light-1": left,
    "--light-2": right,
    "--light-3": ground,
  } as CSSProperties; // React's type has no custom properties.
}
