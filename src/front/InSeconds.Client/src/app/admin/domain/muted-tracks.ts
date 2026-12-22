import { AdminMutedTrack, normalizeSearch } from './admin-playlist';

/** Les titres dont « artiste titre » contient la recherche (sans accent ni casse), l'ordre gardé ; une recherche vide les garde tous. */
export function filterMuted(tracks: readonly AdminMutedTrack[], query: string): readonly AdminMutedTrack[] {
  const wanted = normalizeSearch(query);
  return wanted ? tracks.filter(t => normalizeSearch(`${t.artist} ${t.title}`).includes(wanted)) : tracks;
}

/** Ce qu'on exporte : tous les muets, ou les KO (cherchés sans succès). */
export type MutedExport = 'muted' | 'ko';

/** Les muets cherchés chez Deezer sans succès (rien trouvé, ou versions refusées). */
export function koTracks(tracks: readonly AdminMutedTrack[]): readonly AdminMutedTrack[] {
  return tracks.filter(t => t.reason);
}

/** Un début qu'un tableur lirait comme une formule : le champ est alors précédé d'une apostrophe. */
const FORMULA_START = /^[=+\-@\t\r]/;

function csvField(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Les libellés du fichier : ses en-têtes, et ce que vaut chaque raison. */
export interface MutedCsvLabels {
  artist: string;
  title: string;
  status: string;
  not_found: string;
  refused: string;
}

/**
 * Le fichier CSV des titres muets, tous et eux seuls : une ligne d'en-tête puis « artiste ; titre ; statut » (vide quand le titre n'a pas été cherché). Séparateur `;` et marque UTF-8 pour qu'Excel en français
 * l'ouvre en deux colonnes avec les accents ; un champ qui commencerait une formule est neutralisé.
 */
export function mutedCsv(tracks: readonly AdminMutedTrack[], labels: MutedCsvLabels): string {
  const rows = [[labels.artist, labels.title, labels.status], ...tracks.map(t => [t.artist, t.title, t.reason ? labels[t.reason] : ''])];
  return '\uFEFF' + rows.map(row => `${row.map(csvField).join(';')}\r\n`).join('');
}

/** Le nom du fichier exporté : le site, ce qu'il contient, la playlist (l'identifiant si le titre ne donne rien) et le jour. */
export function mutedFileName(playlistTitle: string, playlistId: number, day: Date, kind: MutedExport = 'muted'): string {
  const slug = normalizeSearch(playlistTitle).split(/[^a-z0-9]/).filter(part => part !== '').join('-').slice(0, 60);
  const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  return `inseconds-${kind === 'ko' ? 'ko' : 'muets'}-${slug || playlistId}-${date}.csv`;
}
