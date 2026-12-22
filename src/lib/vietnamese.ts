/**
 * Turns Vietnamese text into a plain form for accent-insensitive search.
 *
 * Rules:
 * - lowercase;
 * - remove every diacritic (tone marks and vowel marks), and map `đ` / `Đ` to `d`;
 * - every run of characters other than `a-z` and `0-9` becomes one space;
 * - trim the result.
 *
 * Used for `Title.searchText` and for the user's search input, so both sides
 * of a search are normalized the same way. Input may be precomposed (NFC) or
 * decomposed (NFD).
 *
 * @example
 * normalizeVietnamese("Truyện Đặc Sắc Hữu Nghị"); // "truyen dac sac huu nghi"
 *
 * @param input - Any string, including an empty one.
 * @returns The normalized string; "" when nothing letter-like is left.
 */
export function normalizeVietnamese(input: string): string {
  // TODO(owner): implement the rules above. See the tests in vietnamese.test.ts.
  void input;
  throw new Error("TODO(owner): normalizeVietnamese is not written yet");
}
