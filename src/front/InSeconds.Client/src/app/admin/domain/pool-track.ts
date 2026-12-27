/** État de l'extrait d'un morceau, tel que le contrôle de Deezer le connaît (`unknown` : jamais contrôlé). */
export type PreviewState = 'unknown' | 'available' | 'missing';

/** Ce qu'un mode de jeu dit d'un morceau : présent dans `usages` = le mode l'a joué. La date est un jour ISO `yyyy-MM-dd`. */
export interface ModeUsage {
  readonly mode: string;
  readonly unlockDate: string | null;
  /** Réponses données sur ce morceau dans ce mode. */
  readonly answerCount: number;
  /** Parmi elles, celles qui ont trouvé l'artiste ou le titre. */
  readonly foundCount: number;
}

/** Les votes des joueurs du Live : « Encore » et « Moins souvent ». */
export interface TrackFeedback {
  readonly more: number;
  readonly less: number;
}

/** Ce qu'il donne au Live, tous joueurs réunis : une difficulté, à part de celle du Défi. */
export interface TrackHeard {
  readonly answers: number;
  readonly found: number;
  readonly listenedSeconds: number;
}

/**
 * Un morceau du pool tel que l'admin le voit. Le pool est commun à tous les modes : `isUsed` vient du back (un mode
 * au moins l'a joué), et `usages` donne ce que chaque mode en a fait (le Daily : déblocage,
 * réponses).
 */
export interface PoolTrack {
  readonly id: number;
  readonly deezerTrackId: number;
  readonly artist: string;
  readonly title: string;
  /** L'année de sortie lue chez Deezer, `null` tant qu'elle n'est pas connue. */
  readonly releaseYear: number | null;
  readonly preview: PreviewState;
  /** Depuis quand l'extrait est manquant (instant ISO) ; `null` s'il ne l'est pas, ou si la date n'est pas encore connue (morceau déjà manquant avant qu'elle existe). */
  readonly previewMissingSince: string | null;
  readonly isDisabled: boolean;
  readonly isUsed: boolean;
  readonly usages: readonly ModeUsage[];
  /** Les genres de l'album du morceau (noms, par ordre alphabétique) : vides tant qu'ils ne sont pas lus chez Deezer. */
  readonly genres: readonly string[];
  /** Autres titres acceptés comme bonne réponse (saisis par l'admin), jamais montrés aux joueurs : vide, aucun. */
  readonly altTitles: readonly string[];
  /** Les thèmes du morceau (identifiants de la liste de l'admin) : vide tant qu'il n'est classé nulle part. */
  readonly themeIds: readonly number[];
  /** Ce que les joueurs du Live en pensent après l'avoir entendu ; `null` : aucun vote. */
  readonly feedback: TrackFeedback | null;
  /** `null` : personne ne l'a entendu au Live. */
  readonly heard: TrackHeard | null;
  /** Dans le défi du jour d'un mode : peut être renommé (avec un avertissement) mais pas désactivé. */
  readonly inCurrentChallenge: boolean;
}

/** Un thème de la liste de l'admin : un morceau peut en avoir plusieurs. */
export interface PoolTheme {
  readonly id: number;
  readonly name: string;
  /** Combien de morceaux l'ont : un thème sans morceau seulement se supprime. */
  readonly trackCount: number;
  /** Le nom Lucide de son icône (stock de `ui/theme-icon`) ; `null` : aucune. */
  readonly icon: string | null;
}

/** Des morceaux à mettre dans un thème. */
export interface ThemeAssignment {
  readonly themeId: number;
  readonly trackIds: readonly number[];
}

export const THEME_MAX_LENGTH = 60;

const DAY_MS = 86_400_000;

/** Un extrait manquant depuis au moins ce nombre de jours n'est plus un couac d'une nuit : à remplacer ou à désactiver. */
export const LONG_MISSING_DAYS = 3;

/**
 * Les jours entiers écoulés depuis que l'extrait est manquant ; `null` si le morceau ne l'est pas ou si la date n'est pas connue.
 * Jamais négatif (une horloge en retard donne zéro).
 */
export function missingDays(track: Pick<PoolTrack, 'preview' | 'previewMissingSince'>, now: Date): number | null {
  if (track.preview !== 'missing' || track.previewMissingSince === null) return null;
  const since = Date.parse(track.previewMissingSince);
  return Number.isNaN(since) ? null : Math.max(0, Math.floor((now.getTime() - since) / DAY_MS));
}

/** L'extrait manque depuis `LONG_MISSING_DAYS` jours ou plus. */
export function isLongMissing(track: Pick<PoolTrack, 'preview' | 'previewMissingSince'>, now: Date): boolean {
  const days = missingDays(track, now);
  return days !== null && days >= LONG_MISSING_DAYS;
}

/** Ce que le contrôle d'un extrait a rendu pour un morceau : son état, depuis quand il manque, et si Deezer a répondu (sinon l'état est celui d'avant). */
export interface PreviewRecheckResult {
  readonly id: number;
  readonly preview: PreviewState;
  readonly previewMissingSince: string | null;
  readonly answered: boolean;
}

/** Au plus ce nombre de morceaux par demande de contrôle (limite de l'API) : une sélection plus grande part en plusieurs demandes. */
export const RECHECK_MAX_PER_REQUEST = 30;

/** Le bilan d'un contrôle, tel que l'écran le dit : combien ont un extrait, combien manquent encore, combien n'ont pas eu de réponse de Deezer. */
export interface RecheckSummary {
  readonly available: number;
  readonly stillMissing: number;
  readonly noAnswer: number;
}

export function summarizeRecheck(results: readonly PreviewRecheckResult[]): RecheckSummary {
  return {
    available: results.filter(r => r.answered && r.preview === 'available').length,
    stillMissing: results.filter(r => r.answered && r.preview === 'missing').length,
    noAnswer: results.filter(r => !r.answered).length,
  };
}

/** Un morceau que l'un des modes a joué ne se supprime plus : on le retire du tirage (désactivation). */
export function isUsed(track: Pick<PoolTrack, 'isUsed'>): boolean {
  return track.isUsed;
}

/** Ce que ce mode dit du morceau, `null` s'il ne l'a pas joué. */
export function usageOf(track: Pick<PoolTrack, 'usages'>, mode: string): ModeUsage | null {
  return track.usages.find(usage => usage.mode === mode) ?? null;
}

/**
 * La part des réponses qui ont trouvé **l'artiste ou le titre** (au moins l'un des deux : le back ne sépare pas encore les deux), en
 * pourcentage arrondi, tous modes confondus. `null` sans réponse. Ce n'est donc pas « le titre
 * trouvé » de l'écran Stats, qui compte l'artiste et le titre à part.
 */
export function anyFoundRate(track: Pick<PoolTrack, 'usages'>): number | null {
  const answers = answerCount(track);
  if (answers === 0) return null;
  return Math.round((track.usages.reduce((sum, usage) => sum + usage.foundCount, 0) / answers) * 100);
}

/** Sous ce nombre de réponses, un taux ne dit presque rien : l'écran le grise (un seul joueur donne 0 ou 100 %). */
export const SMALL_SAMPLE_ANSWERS = 5;

/** Le taux repose sur trop peu de réponses pour être lu comme une difficulté. */
export function isSmallSample(answers: number): boolean {
  return answers < SMALL_SAMPLE_ANSWERS;
}

/** Les réponses sur lesquelles se calcule `anyFoundRate`. */
export function answerCount(track: Pick<PoolTrack, 'usages'>): number {
  return track.usages.reduce((sum, usage) => sum + usage.answerCount, 0);
}

/** L'écart entre « Encore » et « Moins souvent » (le plus bas : le moins aimé) ; `null` sans vote. */
export function feedbackBalance(track: Pick<PoolTrack, 'feedback'>): number | null {
  return track.feedback ? track.feedback.more - track.feedback.less : null;
}

/** Au Live, la part de ceux qui ont trouvé l'artiste ou le titre, en pourcentage arrondi ; `null` sous `SMALL_SAMPLE_ANSWERS` écoutes. */
export function heardRate(track: Pick<PoolTrack, 'heard'>): number | null {
  return track.heard && !isSmallSample(track.heard.answers) ? Math.round((track.heard.found / track.heard.answers) * 100) : null;
}

/** Au Live, l'écoute moyenne en secondes, au dixième ; `null` sous `SMALL_SAMPLE_ANSWERS` écoutes. */
export function heardSeconds(track: Pick<PoolTrack, 'heard'>): number | null {
  return track.heard && !isSmallSample(track.heard.answers) ? Math.round((track.heard.listenedSeconds / track.heard.answers) * 10) / 10 : null;
}

/** « Artiste - Titre », la forme sous laquelle un morceau est nommé dans l'admin. */
export function trackLabel(track: Pick<PoolTrack, 'artist' | 'title'>): string {
  return `${track.artist} - ${track.title}`;
}

/** Un résultat de la recherche Deezer de l'admin : de quoi écouter l'extrait et ajouter le morceau. */
export interface DeezerResult {
  readonly deezerTrackId: number;
  readonly artist: string;
  readonly title: string;
  readonly previewUrl: string | null;
}

/** Longueurs maximales de l'artiste et du titre (celles de l'API). */
export const ARTIST_MAX_LENGTH = 200;
export const TITLE_MAX_LENGTH = 300;
/** Nombre maximal d'autres titres par morceau (validateur de l'API). */
export const ALT_TITLES_MAX = 5;
/** Longueur maximale du genre saisi (validateur de l'API). */
export const GENRE_MAX_LENGTH = 60;

/** Ce que l'admin peut corriger : les deux noms, non vides une fois les espaces retirés. */
export function isValidTrackName(artist: string, title: string): boolean {
  const a = artist.trim();
  const t = title.trim();
  return a.length > 0 && a.length <= ARTIST_MAX_LENGTH && t.length > 0 && t.length <= TITLE_MAX_LENGTH;
}
