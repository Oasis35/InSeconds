import { Injectable, Injector, inject } from '@angular/core';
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
 * Un défi qui mérite un coup d'œil avant de jouer : un avertissement (petite playlist, peu de morceaux retrouvés, très longue), ou une playlist Spotify, dont
 * le bilan « N / M retrouvés » et les morceaux perdus (à retrouver à la main) se lisent sur l'écran du défi prêt. Une playlist Deezer sans réserve ouvre le jeu tout de suite.
 */
function needsReview(challenge: CreatedChallenge): boolean {
  return playWarning(challenge) !== null || challenge.sourceTracks !== null;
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

  /** Crée le défi sur le texte collé puis lance le jeu, sauf si le défi demande un choix d'abord. */
  async create(text: string): Promise<LaunchResult> {
    if (!isPlaylistInputValid(text)) return { kind: 'invalid_playlist' };
    const outcome = await this.api.create(text);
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
