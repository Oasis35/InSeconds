import { Injectable, Injector, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ModalService } from '../../../ui/modal/modal.service';
import { PlaylistsApi, PlaylistsRefusal } from '../../data-access/playlists.api';
import { CreatedChallenge, isPlaylistInputValid, playWarning } from '../../domain/challenge';
import { PlayWarningChoice, PlayWarningComponent, PlayWarningData } from '../../ui/play-warning/play-warning.component';

/** Ce que donne un lancement : le jeu s'ouvre, le défi est prêt mais demande un choix avant de jouer, le joueur a renoncé, ou une issue qui n'est pas une réussite. */
export type LaunchResult =
  | { readonly kind: 'started' }
  | { readonly kind: 'ready'; readonly challenge: CreatedChallenge }
  | { readonly kind: 'cancelled' }
  | { readonly kind: PlaylistsRefusal }
  | { readonly kind: 'error' };

/**
 * Un défi qui mérite un coup d'œil avant de jouer : un avertissement (peu de morceaux retrouvés, très longue), une petite playlist, ou une playlist Spotify, dont
 * le bilan « N / M retrouvés » et les morceaux perdus (à retrouver à la main) se lisent sur l'écran du défi prêt. Une playlist Deezer sans réserve ouvre le jeu tout de suite.
 */
function needsReview(challenge: CreatedChallenge): boolean {
  return playWarning(challenge) !== null || challenge.smallPlaylist || challenge.sourceTracks !== null;
}

/** Combien de tours de recherche au plus avant de créer quand même (la recherche continue en arrière-plan), et combien de tours sans progrès on tolère. */
const MAX_PREPARE_ROUNDS = 80;
const MAX_STALLED_ROUNDS = 3;

/** Où en est la recherche des versions jouables d'un premier dépôt : combien de titres sans extrait y étaient au début, et combien restent. */
export interface PrepareProgress {
  readonly total: number;
  readonly left: number;
}

/** Ce qu'on retient d'un tour de recherche à l'autre. */
interface PrepareState {
  total: number;
  previousLeft: number;
  stalled: number;
}

/** Ce que donne un ▶ : jamais « prêt », le défi se rejoue sans passer par l'écran du défi prêt. */
export type ReplayResult = Exclude<LaunchResult, { readonly kind: 'ready' }>;

/**
 * Le chemin le plus court vers le premier son, partagé par l'accueil, l'écran de création et « Rejouer » : le lien collé devient un défi, puis le jeu
 * s'ouvre tout de suite sur le premier morceau (`autoStart`, résolu avant le changement d'écran), sans écran « défi prêt » ni d'arrivée entre les deux.
 * Un défi qui mérite un coup d'œil (avertissement, ou playlist Spotify) revient en `ready` : la page montre alors le défi prêt, où
 * l'avertissement garde sa place. Le texte collé n'est jamais gardé ni remonté.
 */
@Injectable()
export class PlaylistLauncher {
  private readonly api = inject(PlaylistsApi);
  private readonly router = inject(Router);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);

  /** La recherche des versions jouables en cours (seulement quand la playlist n'a pas assez de titres jouables tout de suite) ; `null` hors de là. */
  readonly preparing = signal<PrepareProgress | null>(null);
  /** L'attente avant de rappeler quand Deezer a coupé la recherche (modifiable par les tests). */
  retryDelayMs = 3000;

  /**
   * Quand la playlist n'a pas assez de titres jouables : on cherche par lots les versions jouables de ses titres sans extrait et `preparing` dit où on en est. Un refus
   * (droit, lien) est rendu tout de suite ; une panne ou un arrêt de la recherche laisse quand même réessayer la création.
   */
  private async prepare(text: string): Promise<LaunchResult | null> {
    const state: PrepareState = { total: 0, previousLeft: Number.MAX_SAFE_INTEGER, stalled: 0 };
    try {
      for (let round = 0; round < MAX_PREPARE_ROUNDS; round++) {
        const result = await this.prepareRound(text, round, state);
        if (result !== 'more') return result;
      }
      return null;
    } finally {
      this.preparing.set(null);
    }
  }

  /** Un tour de recherche : `'more'` s'il reste des titres à chercher, sinon la fin (un refus au premier tour, ou rien). */
  private async prepareRound(text: string, round: number, state: PrepareState): Promise<LaunchResult | 'more' | null> {
    const outcome = await this.api.prepare(text);
    if (outcome.kind !== 'ok') return outcome.kind !== 'error' && round === 0 ? { kind: outcome.kind } : null;
    if (outcome.left === 0) return null;
    if (round === 0) state.total = outcome.left;
    this.preparing.set({ total: Math.max(state.total, outcome.left), left: outcome.left });
    state.stalled = outcome.left < state.previousLeft ? 0 : state.stalled + 1;
    state.previousLeft = outcome.left;
    if (state.stalled >= MAX_STALLED_ROUNDS) return null;
    if (outcome.unavailable) await this.pause();
    return 'more';
  }

  private pause(): Promise<void> {
    return new Promise<void>(resolve => setTimeout(resolve, this.retryDelayMs));
  }

  /**
   * Crée le défi sur le texte collé puis lance le jeu, sauf si le défi demande un choix d'abord. On joue tout de suite sur les titres qui ont déjà un extrait : le
   * serveur cherche les versions jouables des autres en arrière-plan. La recherche n'est attendue que s'il n'y a pas assez de titres jouables pour créer.
   */
  async create(text: string): Promise<LaunchResult> {
    if (!isPlaylistInputValid(text)) return { kind: 'invalid_playlist' };
    let outcome = await this.api.create(text);
    if (outcome.kind === 'not_enough_tracks') {
      const refused = await this.prepare(text);
      if (refused !== null) return refused;
      outcome = await this.api.create(text);
    }
    if (outcome.kind !== 'ok') return { kind: outcome.kind };
    if (needsReview(outcome.challenge)) return { kind: 'ready', challenge: outcome.challenge };
    return (await this.open(outcome.challenge.code)) ? { kind: 'started' } : { kind: 'error' };
  }

  /** ▶ d'une playlist connue : un nouveau tirage (la playlist a pu changer), l'avertissement « très longue » s'il y a lieu, puis le jeu. */
  async replay(code: string): Promise<ReplayResult> {
    const outcome = await this.api.redraw(code);
    if (outcome.kind !== 'ok') return { kind: outcome.kind };
    // La playlist a été relue pour ce tirage : si elle est devenue plus longue que le plafond de lecture, on le dit avant de lancer le jeu. Les autres
    // avertissements (petite playlist, peu de morceaux retrouvés) ne se disent qu'à la création, pas à chaque ▶.
    if (!(await this.confirmPlay(outcome.challenge))) return { kind: 'cancelled' };
    return (await this.open(outcome.challenge.code)) ? { kind: 'started' } : { kind: 'error' };
  }

  /** Ouvre le jeu sur le premier morceau ; la route lit le défi et crée la partie avant le changement d'écran. */
  open(code: string): Promise<boolean> {
    return this.router.navigate(['/p', code], { state: { autoStart: true } });
  }

  private async confirmPlay(challenge: CreatedChallenge): Promise<boolean> {
    if (playWarning(challenge) !== 'capped') return true;
    const ref = this.modal.open<PlayWarningChoice, PlayWarningData, PlayWarningComponent>(PlayWarningComponent, {
      data: { kind: 'capped', playable: challenge.playableTracks, read: challenge.sourceTracks, lost: 0, announced: challenge.truncatedFrom, limit: challenge.truncatedAt },
      injector: this.injector,
    });
    return (await firstValueFrom(ref.closed)) === true;
  }
}

/** Le message de chaque issue qui n'est pas une réussite (« error » : une erreur à réessayer). */
export function launchMessageKey(kind: PlaylistsRefusal | 'error'): string {
  switch (kind) {
    case 'error': return 'playlists.create.failed';
    case 'too_many_requests': return 'errors.common.too_many_requests';
    default: return `errors.playlists.${kind}`;
  }
}
