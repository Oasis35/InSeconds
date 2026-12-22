import { normalizeSearch } from './admin-playlist';

/** Un titre que la playlist ne peut pas jouer (ni extrait, ni version de remplacement) : artiste et titre, rien d'autre. */
export interface AdminMutedTrack {
  artist: string;
  title: string;
}

/** Les titres dont « artiste titre » contient la recherche (sans accent ni casse), l'ordre gardé ; une recherche vide les garde tous. */
export function filterMuted(tracks: readonly AdminMutedTrack[], query: string): readonly AdminMutedTrack[] {
  const wanted = normalizeSearch(query);
  return wanted ? tracks.filter(t => normalizeSearch(`${t.artist} ${t.title}`).includes(wanted)) : tracks;
}

/** Un début qu'un tableur lirait comme une formule : le champ est alors précédé d'une apostrophe. */
const FORMULA_START = /^[=+\-@\t\r]/;

function csvField(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/**
 * Le fichier CSV des titres muets, tous et eux seuls : une ligne d'en-tête puis « artiste ; titre ». Séparateur `;` et marque UTF-8 pour qu'Excel en français
 * l'ouvre en deux colonnes avec les accents ; un champ qui commencerait une formule est neutralisé.
 */
export function mutedCsv(tracks: readonly AdminMutedTrack[], headers: AdminMutedTrack): string {
  return '\uFEFF' + [headers, ...tracks].map(t => `${csvField(t.artist)};${csvField(t.title)}\r\n`).join('');
}

/** Le nom du fichier exporté, tiré du titre de la playlist (l'identifiant si le titre ne donne rien). */
export function mutedFileName(playlistTitle: string, playlistId: number): string {
  const slug = normalizeSearch(playlistTitle).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `titres-muets-${slug || playlistId}.csv`;
}
