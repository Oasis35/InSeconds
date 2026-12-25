import { ClipState, clipPresentation } from './videos';

/** La priorité qu'un import peut donner à un candidat : une indication de l'admin (A d'abord), jamais calculée. */
export type CandidatePriority = 'A' | 'B' | 'C';

export const CANDIDATE_PRIORITIES: readonly CandidatePriority[] = ['A', 'B', 'C'];

/** Où en est la lecture chez Deezer : pas encore lu, lu, ou inconnu de Deezer. */
export type CandidateStatus = 'pending' | 'ready' | 'not_found';

/** D'où vient un candidat : l'admin, la tâche de suggestion (Deezer) ou un contributeur. */
export type CandidateSource = 'manual' | 'suggestion' | 'contributor';

export const CANDIDATE_SOURCES: readonly CandidateSource[] = ['suggestion', 'contributor', 'manual'];

/** Un morceau du sas « À valider » : pas dans le pool, donc jamais tiré, tant que l'admin ne l'a pas ajouté. */
export interface Candidate {
  readonly id: number;
  readonly deezerTrackId: number;
  readonly priority: CandidatePriority | null;
  readonly source: CandidateSource;
  readonly status: CandidateStatus;
  readonly artist: string | null;
  readonly title: string | null;
  readonly releaseYear: number | null;
  readonly rank: number | null;
  /** L'état de l'extrait chez Deezer (`unknown` tant que le candidat n'est pas lu). */
  readonly preview: 'unknown' | 'available' | 'missing';
  /** Un morceau du pool a déjà cet identifiant Deezer. */
  readonly inCatalogue: boolean;
  readonly isDismissed: boolean;
  /** L'ajout au pool est demandé et pas encore fait. */
  readonly isAdding: boolean;
  /** Combien de comptes ont proposé ce morceau (0 : il ne vient pas d'une proposition). */
  readonly proposalCount: number;
  /** Le pseudo du premier compte qui l'a proposé ; `null` : aucun, ou compte effacé. */
  readonly proposedBy: string | null;
  /** Soumis au vote des contributeurs (il reste dans le sas : le vote n'est qu'un indice, le dernier clic est celui de l'admin). */
  readonly inVote: boolean;
  /** Les voix reçues (jamais le détail par pseudo : l'API n'en donne pas). */
  readonly votes: VoteTotals;
  /** Le total des voix atteint le minimum réglé : le résultat est assez solide pour être lu. */
  readonly voteResultReady: boolean;
  /** Les fans de l'artiste chez Deezer ; `null` : pas encore lus, ou Deezer n'a pas répondu (jamais zéro faute de réponse). */
  readonly artistFans: number | null;
  /** Dans combien de playlists suivies la tâche de suggestion l'a trouvé ; `null` : morceau manuel ou d'un contributeur. */
  readonly playlistCount: number | null;
  /** Le taux « Trouvé » (%) des morceaux de l'artiste déjà au pool ; `null` : moins de 10 réponses, ou aucun morceau de lui au pool. */
  readonly artistFoundPercent: number | null;
  /** Les réponses cumulées derrière ce taux (0 sans morceau de l'artiste au pool). */
  readonly artistAnswerCount: number;
  /** Les morceaux de l'artiste déjà au pool. */
  readonly artistPoolTrackCount: number;
  /** La vidéo YouTube retenue (ou provisoire) ; `null` : aucune. */
  readonly youtubeVideoId: string | null;
  /** Où en est la recherche du clip ; `null` : pas encore cherché. */
  readonly youtubeState: ClipState | null;
  /** La fiche MusicBrainz ; `null` : pas demandée, ou MusicBrainz ne connaît pas le morceau. */
  readonly musicBrainz: CandidateRecording | null;
}

/** Ce que MusicBrainz dit du morceau : un indice pour l'admin. */
export interface CandidateRecording {
  readonly recordingId: string;
  /** L'année de première sortie (l'année du candidat reste celle de Deezer) ; `null` : inconnue. */
  readonly year: number | null;
  /** Le pays de l'artiste (ISO, deux lettres) ; `null` : inconnu. */
  readonly country: string | null;
  readonly isCover: boolean;
  readonly isLive: boolean;
}

export type RecordingTag = 'cover' | 'live';

/** Ce qui fait que ce n'est pas la version attendue : reprise, live. Vide la plupart du temps. */
export function recordingTags(candidate: Candidate): readonly RecordingTag[] {
  const recording = candidate.musicBrainz;
  const tags: RecordingTag[] = [];
  if (recording?.isCover) tags.push('cover');
  if (recording?.isLive) tags.push('live');
  return tags;
}

/** La fiche publique de l'enregistrement. */
export function recordingUrl(recording: CandidateRecording): string {
  return `https://musicbrainz.org/recording/${encodeURIComponent(recording.recordingId)}`;
}

/** Le tri de la liste, côté serveur : `default` garde l'ordre de l'écran (priorité, puis rang), les autres trient par indicateur, du plus fort au plus faible. */
export type CandidateSort = 'default' | 'rank' | 'fans' | 'rate' | 'added';

export const CANDIDATE_SORTS: readonly CandidateSort[] = ['default', 'rank', 'fans', 'rate', 'added'];

/**
 * D'où vient une donnée de la carte : les contributeurs (leur vote), les joueurs (le taux « Trouvé » de l'artiste au pool) puis les sources externes
 * (Deezer, MusicBrainz, puis YouTube). C'est l'ordre des lignes de la carte et des groupes de l'écran Sources.
 */
export type DataSource = 'contributors' | 'players' | 'deezer' | 'musicbrainz' | 'youtube';

export const DATA_SOURCES: readonly DataSource[] = ['contributors', 'players', 'deezer', 'musicbrainz', 'youtube'];

/** Le candidat est au vote des contributeurs (un écarté n'y est plus). */
export function isInVote(candidate: Candidate): boolean {
  return candidate.inVote && !candidate.isDismissed;
}

/**
 * Les sources qui ont quelque chose à dire de ce candidat, dans l'ordre de la carte : une source sans donnée n'a pas de ligne (pas de tiret, pas de « 0 »).
 * Repliée, une ligne ne montre que ses indicateurs principaux (le vote, le taux, le rang et les fans) ; dépliée (`open`), elle ajoute ses détails (voix,
 * proposants, réponses derrière le taux, année et playlists), qui peuvent à eux seuls faire exister la ligne de Deezer ou celle des contributeurs.
 */
export function sourcesWithData(candidate: Candidate, open: boolean, videosConfigured = false): readonly DataSource[] {
  const result: DataSource[] = [];
  // Un candidat proposé par des contributeurs mais pas au vote garde sa ligne dépliée : c'est là que se lisent les proposants.
  if (isInVote(candidate) || (open && candidate.proposalCount > 0)) result.push('contributors');
  if (candidate.artistFoundPercent !== null) result.push('players');
  if (candidate.rank !== null || candidate.artistFans !== null || (open && candidate.playlistCount !== null))
    result.push('deezer');
  if (candidate.musicBrainz !== null) result.push('musicbrainz');
  // YouTube vient en dernier, et seulement quand les vidéos sont configurées (sans clé ou interrupteur fermé : aucun bloc YouTube nulle part). Un morceau lu
  // a toujours son bloc (même sans vidéo : c'est là qu'on colle un lien) ; ce que dit le bloc est `clipPresentation`, qui ne dépend ici que de l'état du candidat.
  if (clipPresentation(candidate, { configured: videosConfigured, video: null, pending: false, unavailable: false }) !== null) result.push('youtube');
  return result;
}

/**
 * La bande a de quoi se déplier : un détail que la ligne ne montre pas (voix du vote, proposants, réponses derrière le taux, rang Deezer, playlists).
 * Quand les vidéos sont configurées (`videosConfigured`), toute carte lue (`ready`) se déplie : le panneau sert aussi à coller un lien et à chercher sur YouTube.
 * Les fans de Deezer se lisent déjà sous le titre au téléphone, et l'année est sur la ligne de l'artiste : ils ne suffisent pas. Le rang n'est plus sur la ligne : il suffit.
 */
export function isExpandable(candidate: Candidate, videosConfigured = false): boolean {
  return (videosConfigured && candidate.status === 'ready') || isInVote(candidate) || candidate.proposalCount > 0 || candidate.artistFoundPercent !== null || candidate.rank !== null || candidate.playlistCount !== null
    || candidate.musicBrainz !== null;
}

/**
 * Le dépliage passe par le titre quand la ligne n'a aucune pastille (YouTube ni Deezer) à toucher : la bande est cachée sur PC comme sur téléphone sans elle (aucune vidéo retenue ou YouTube fermé, et ni rang ni fans Deezer). Sans cela rien ne déplierait une carte qui a un détail (vote, taux, rang, proposants, bloc YouTube pour coller un lien). Le titre devient le bouton,
 * sans ligne ni colonne de plus.
 */
export function togglesFromTitle(candidate: Candidate, videosConfigured = false): boolean {
  if (candidate.status !== 'ready' || !isExpandable(candidate, videosConfigured) || hasDeezerPill(candidate)) return false;
  const pill = clipPresentation(candidate, { configured: videosConfigured, video: null, pending: false, unavailable: false });
  return pill === null || pill === 'none';
}

/** La ligne a une gélule Deezer : le rang ou les fans de l'artiste sont connus. */
export function hasDeezerPill(candidate: Candidate): boolean {
  return candidate.rank !== null || candidate.artistFans !== null;
}

/** La carte a de quoi montrer une bande : au moins une source avec une donnée. */
export function hasIndicatorDetail(candidate: Candidate, videosConfigured = false): boolean {
  return sourcesWithData(candidate, true, videosConfigured).length > 0 || candidate.proposalCount > 0;
}

/** Les voix d'un candidat au vote : oui, non, « ne connaît pas ». */
export interface VoteTotals {
  readonly yes: number;
  readonly no: number;
  readonly unknown: number;
}

export function voteTotal(votes: VoteTotals): number {
  return votes.yes + votes.no + votes.unknown;
}

/** Ce qu'on peut soumettre au vote : un candidat qu'on pourrait ajouter, pas déjà au vote ni écarté (la même règle que l'API). */
export function isVotable(candidate: Candidate): boolean {
  return isAddable(candidate) && !candidate.isDismissed && !candidate.inVote;
}

/** Ceux qui sont au vote en ce moment (écartés exclus : un écarté n'est plus au vote) : le chiffre de la pastille « Au vote ». */
export function voteCount(candidates: readonly Candidate[]): number {
  return candidates.filter(c => c.inVote && !c.isDismissed).length;
}

/** Ce qu'on peut cocher, ajouter ou écouter : lu, avec un extrait, pas déjà au pool, pas déjà en cours d'ajout. */
export function isAddable(candidate: Candidate): boolean {
  return candidate.status === 'ready' && candidate.preview === 'available' && !candidate.inCatalogue && !candidate.isAdding;
}

/** Ceux qui restent à traiter (ni écartés, ni ajoutés) : le chiffre de l'onglet et du segment « À valider ». */
export function todoCount(candidates: readonly Candidate[]): number {
  return candidates.filter(c => !c.isDismissed).length;
}

/** Le filtre de la liste : à traiter, au vote (une partie de « à traiter »), ou écartés. */
export type CandidateView = 'todo' | 'vote' | 'dismissed';

export type PriorityFilter = CandidatePriority | 'none' | null;

/** Le filtre d'origine : une origine, ou toutes (`null`). */
export type SourceFilter = CandidateSource | null;

/** Les candidats d'une vue (les ajoutés quittent le sas : la liste n'en a plus). */
export function candidatesOf(
  candidates: readonly Candidate[], view: CandidateView, priority: PriorityFilter, source: SourceFilter = null,
): Candidate[] {
  return candidates
    .filter(c => c.isDismissed === (view === 'dismissed'))
    .filter(c => view !== 'vote' || c.inVote)
    .filter(c => source === null || c.source === source)
    .filter(c => priority === null || (priority === 'none' ? c.priority === null : c.priority === priority));
}

/** A, B, C puis sans priorité, et dans chacune le plus connu (rang Deezer) d'abord ; les morceaux pas encore lus à la fin. */
export function sortCandidates(candidates: readonly Candidate[]): Candidate[] {
  const order = (c: Candidate) => (c.priority === null ? CANDIDATE_PRIORITIES.length : CANDIDATE_PRIORITIES.indexOf(c.priority));
  return [...candidates].sort((a, b) =>
    order(a) - order(b) || (b.rank ?? -1) - (a.rank ?? -1) || a.id - b.id);
}
