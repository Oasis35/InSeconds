import { inject } from '@angular/core';
import { ResolveFn, Router } from '@angular/router';
import { SessionLoader } from '../../account/data-access/session-loader';
import { PlayChallenge, StartedPlay } from '../domain/play';
import { PlaylistPlayApi } from './playlist-play.api';

/** Le défi lu et la partie créée (ou reprise) avant l'arrivée sur `/p/<code>`. */
export interface AutoStartPlay {
  readonly challenge: PlayChallenge;
  readonly play: StartedPlay;
}

/**
 * Le ▶ de « Tes playlists » (navigation avec `autoStart`) : le défi est lu et la partie créée **avant** de changer d'écran, puisque le routeur garde
 * la page du clic tant qu'une résolution est en cours. Aucun écran de chargement ni d'arrivée ne s'intercale. Rien à résoudre pour un lien ouvert
 * directement, et sur un échec (`null`) la page reprend la main : elle lit le défi elle-même et dit l'erreur à sa place.
 */
export const autoStartResolver: ResolveFn<AutoStartPlay | null> = async route => {
  if (inject(Router).getCurrentNavigation()?.extras.state?.['autoStart'] !== true) return null;
  const code = route.paramMap.get('code');
  if (!code) return null;
  const api = inject(PlaylistPlayApi);
  const sessionLoader = inject(SessionLoader);
  try {
    const view = await api.view(code);
    if (view.kind !== 'ok') return null;
    await sessionLoader.ensureGuest();
    const started = await api.start(code);
    return started.kind === 'ok' ? { challenge: view.challenge, play: started.play } : null;
  } catch {
    // Pas d'identité d'invité : la page reprend la main et le dit à sa façon.
    return null;
  }
};
