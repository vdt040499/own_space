/** The singular and plural of a counted noun, from the messages file. */
export type CountForms = { one: string; many: string };

/** "1 chapter", "12 chapters", "0 chapters". */
export function countLabel(count: number, forms: CountForms): string {
  return `${count} ${count === 1 ? forms.one : forms.many}`;
}
