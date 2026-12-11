/** Un nombre en entier avec le séparateur de milliers de la langue (« 1 873 402 551 » en français avec une espace fine insécable, « 1,873,402,551 » en anglais), jamais abrégé. */
export function formatFullNumber(value: number, lang: string): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(value);
}
