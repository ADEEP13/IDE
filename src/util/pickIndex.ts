/** Index chosen in the device <select>, or null for the placeholder (Number('') is 0, so check first). */
export function pickIndex(value: string, count: number): number | null {
  if (value === '') return null;
  const i = Number(value);
  return Number.isInteger(i) && i >= 0 && i < count ? i : null;
}
