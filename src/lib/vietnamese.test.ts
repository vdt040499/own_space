import { describe, expect, it } from "vitest";
import { normalizeVietnamese } from "./vietnamese";

describe("normalizeVietnamese", () => {
  it.each([
    ["Truyện Đặc Sắc Hữu Nghị", "truyen dac sac huu nghi"],
    ["ĐÀ LẠT", "da lat"],
    ["  Mèo   Mun  ", "meo mun"],
    ["Võ Sĩ: Gió Bấc!", "vo si gio bac"],
    ["Chương 10.5", "chuong 10 5"],
    ["Robot Nhỏ và Cây Xoài", "robot nho va cay xoai"],
    ["Truye\u0302\u0323n", "truyen"], // decomposed input (e + circumflex + dot below)
    ["", ""],
    ["!!! ...", ""],
  ])("normalizes %j to %j", (input, expected) => {
    expect(normalizeVietnamese(input)).toBe(expected);
  });
});
