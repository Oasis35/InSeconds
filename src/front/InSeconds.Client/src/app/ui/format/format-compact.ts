/**
 * Un grand nombre en notation courte, dans le format de la langue : « 846 k » et « 4,12 M » en français, « 846K » et « 4.12M » en anglais (trois chiffres
 * significatifs : un rang ou un nombre de fans se lit d'un coup d'œil, le détail à l'unité n'apprend rien). Sous 1 000, le nombre tel quel.
 */
export function formatCompact(value: number, lang: string): string {
  return new Intl.NumberFormat(lang, { notation: 'compact', maximumSignificantDigits: 3 }).format(value);
}
