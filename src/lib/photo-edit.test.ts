import { describe, expect, it } from "vitest";
import {
  FILTER_GROUPS,
  FILTER_NAMES,
  filterOf,
  FILTERS,
  filterTone,
  fitCrop,
  groupOf,
  isUnedited,
  MIN_CROP,
  mirror,
  moveCrop,
  NO_EDIT,
  parsePhotoEdit,
  photoEditSchema,
  resizeCrop,
  straightenScale,
  TONE_GROUPS,
  turn,
  type PhotoEdit,
} from "./photo-edit";

const crop = { left: 0.1, top: 0.2, width: 0.3, height: 0.4 };
const edit: PhotoEdit = { ...NO_EDIT, turns: 1, angle: 5, crop };

/** Rounded, because fractions like 0.1 are not exact. */
const rounded = (value: object) =>
  JSON.parse(
    JSON.stringify(value, (_, v) =>
      typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v,
    ),
  );

describe("photoEditSchema", () => {
  it("accepts an edit and reads it back", () => {
    expect(photoEditSchema.parse(edit)).toEqual(edit);
    expect(parsePhotoEdit(JSON.parse(JSON.stringify(edit)))).toEqual(edit);
  });

  it.each([
    ["a crop outside the picture", { crop: { ...crop, left: 0.8 } }],
    ["a crop of nothing", { crop: { ...crop, width: 0 } }],
    ["five turns", { turns: 5 }],
    ["too far", { angle: 40 }],
    ["not a number", { angle: Number.NaN }],
    ["too bright", { tone: { ...NO_EDIT.tone, brightness: 101 } }],
    ["negative sharpness", { tone: { ...NO_EDIT.tone, sharpness: -1 } }],
  ])("refuses %s", (_name, wrong) => {
    expect(photoEditSchema.safeParse({ ...edit, ...wrong }).success).toBe(
      false,
    );
  });

  it("reads an edit from before the beauty sliders", () => {
    const { brightness, contrast, saturation } = edit.tone;
    const { warmth, clarity, sharpness } = edit.tone;
    const old = {
      ...{ brightness, contrast, saturation },
      ...{ warmth, clarity, sharpness },
    };
    expect(parsePhotoEdit({ ...edit, tone: old })).toEqual(edit);
  });

  it("treats unreadable settings as not edited", () => {
    expect(parsePhotoEdit(null)).toBeNull();
    expect(parsePhotoEdit({ turns: 1 })).toBeNull();
  });

  it("accepts every filter", () => {
    for (const tone of Object.values(FILTERS)) {
      expect(photoEditSchema.safeParse({ ...edit, tone }).success).toBe(true);
    }
  });
});

describe("turn and mirror", () => {
  it("keeps the same part selected", () => {
    expect(rounded(turn(edit, "right"))).toEqual({
      ...edit,
      turns: 2,
      crop: { left: 0.4, top: 0.1, width: 0.4, height: 0.3 },
    });
    expect(rounded(mirror(edit))).toEqual({
      ...edit,
      mirrored: true,
      turns: 3,
      angle: -5,
      crop: { ...crop, left: 0.6 },
    });
  });

  it("comes back to where it was", () => {
    expect(rounded(turn(turn(edit, "right"), "left"))).toEqual(edit);
    expect(rounded(mirror(mirror(edit)))).toEqual(edit);
    let four = NO_EDIT;
    for (let i = 0; i < 4; i++) four = turn(four, "right");
    expect(isUnedited(four)).toBe(true);
    expect(isUnedited(mirror(mirror(NO_EDIT)))).toBe(true);
  });

  it("always gives a crop the server accepts", () => {
    let now: PhotoEdit = { ...edit, crop: { ...crop, left: 0.7 } };
    for (let i = 0; i < 12; i++) {
      now = i % 3 === 2 ? mirror(now) : turn(now, "left");
      expect(photoEditSchema.safeParse(now).success).toBe(true);
    }
  });
});

describe("straightenScale", () => {
  it("keeps all of a straight picture", () => {
    expect(straightenScale(1.5, 0)).toBe(1);
  });

  it("leaves no empty corner, whatever the shape", () => {
    for (const shape of [0.4, 1, 1.5, 3]) {
      const scale = straightenScale(shape, -10);
      expect(scale).toBe(straightenScale(shape, 10));
      const radians = (10 * Math.PI) / 180;
      // A corner of the kept part, turned back, is inside the picture.
      const [x, y] = [(scale * shape) / 2, scale / 2];
      const across = x * Math.cos(radians) + y * Math.sin(radians);
      const along = x * Math.sin(radians) + y * Math.cos(radians);
      expect(across).toBeLessThanOrEqual(shape / 2 + 1e-9);
      expect(along).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });
});

describe("crop", () => {
  it("moves but stays inside", () => {
    expect(rounded(moveCrop(crop, [0.1, -0.1]))).toEqual({
      ...crop,
      left: 0.2,
      top: 0.1,
    });
    expect(rounded(moveCrop(crop, [5, -5]))).toEqual({
      ...crop,
      left: 0.7,
      top: 0,
    });
  });

  it("drags a corner and keeps the opposite one", () => {
    expect(rounded(resizeCrop(crop, [-1, -1], [-0.05, 0.1]))).toEqual({
      left: 0.05,
      top: 0.3,
      width: 0.35,
      height: 0.3,
    });
    expect(rounded(resizeCrop(crop, [1, 1], [9, 9]))).toEqual({
      left: 0.1,
      top: 0.2,
      width: 0.9,
      height: 0.8,
    });
  });

  it("drags a side and leaves the other direction alone", () => {
    expect(rounded(resizeCrop(crop, [1, 0], [0.2, 0.3]))).toEqual({
      ...crop,
      width: 0.5,
    });
  });

  it("does not get smaller than the smallest crop", () => {
    const small = resizeCrop(crop, [1, 1], [-9, -9]);
    expect(small.width).toBe(MIN_CROP);
    expect(small.height).toBe(MIN_CROP);
  });

  it("keeps a fixed shape from every corner", () => {
    for (const handle of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      for (const by of [
        [0.4, 0.1],
        [-0.4, 0.3],
        [-9, -9],
        [9, 9],
      ] as const) {
        const next = resizeCrop(crop, handle, by, 0.75);
        expect(next.width / next.height).toBeCloseTo(0.75);
        expect(
          photoEditSchema.safeParse({ ...NO_EDIT, crop: next }).success,
        ).toBe(true);
      }
    }
  });

  it("fits a shape around the old middle", () => {
    const fitted = fitCrop({ left: 0.6, top: 0, width: 0.2, height: 1 }, 0.5);
    expect(rounded(fitted)).toEqual({
      left: 0.45,
      top: 0,
      width: 0.5,
      height: 1,
    });
    expect(fitCrop(crop, 2)).toMatchObject({ left: 0, width: 1, height: 0.5 });
  });
});

describe("filterOf", () => {
  it("names the filter the sliders match", () => {
    expect(filterOf(NO_EDIT.tone)).toMatchObject({ name: "none" });
    expect(filterOf(FILTERS.clear)).toEqual({ name: "clear", strength: 100 });
    expect(filterOf({ ...FILTERS.clear, warmth: 1 })).toBeNull();
  });

  it("finds a filter that was made weaker", () => {
    const tone = filterTone({ name: "milky", strength: 50 });
    expect(tone).toMatchObject({ smoothness: 35, brightness: 24, warmth: -4 });
    expect(filterOf(tone)).toEqual({ name: "milky", strength: 50 });
    const weak = filterTone({ name: "cool", strength: 10 });
    expect(photoEditSchema.safeParse({ ...edit, tone: weak }).success).toBe(
      true,
    );
    expect(Object.values(weak).some((value) => Object.is(value, -0))).toBe(
      false,
    );
  });

  it("has a slider for every value and a filter for every group", () => {
    const sliders = Object.values(TONE_GROUPS).flat();
    expect(sliders.map(({ name }) => name).sort()).toEqual(
      Object.keys(NO_EDIT.tone).sort(),
    );
    expect(groupOf("noir")).toBe("classic");
    expect(groupOf("none")).toBe("beauty");
  });

  it("recognises every filter at any strength", () => {
    for (const name of FILTER_NAMES.filter((name) => name !== "none")) {
      for (const strength of [35, 70, 100]) {
        expect(filterOf(filterTone({ name, strength }))?.name).toBe(name);
      }
    }
  });

  it("shows every filter once", () => {
    expect(["none", ...Object.values(FILTER_GROUPS).flat()].sort()).toEqual(
      [...FILTER_NAMES].sort(),
    );
  });
});
