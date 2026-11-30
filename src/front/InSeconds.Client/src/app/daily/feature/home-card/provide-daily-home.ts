import { Provider, computed, inject } from '@angular/core';
import { HOME_CHALLENGE, HomeChallenge, HomePhase } from '../../../home/data-access/home-challenge';
import { HomeStore } from '../../data-access/home.store';
import { DailyScreen } from '../../domain/daily-screen';
import { DailyLauncher } from '../daily-shell/daily-launcher';
import { DailyHomeCardComponent } from './home-card.component';

/**
 * Où en est l'accueil pour la page : tant que la manche s'ouvre ou que l'état n'est pas lu, `loading` ; un défi à jouer, à reprendre ou absent,
 * `play` ; un défi fait (ou abandonné), `done` ; une lecture en échec, `error`.
 */
export function homePhaseOf(screen: DailyScreen, starting: boolean): HomePhase {
  if (starting) return 'loading';
  switch (screen) {
    case 'welcome':
    case 'resume_prompt':
    case 'no_challenge':
      return 'play';
    case 'done':
    case 'already_played':
      return 'done';
    case 'error':
      return 'error';
    default:
      return 'loading';
  }
}

/**
 * La carte du défi du jour que `HomePage` (domaine `home`) pose au centre de l'accueil. À fournir avec `HomeStore` et `DailyLauncher`
 * (`DailyShellComponent`), que la carte et la phase lisent.
 */
export function provideDailyHome(): Provider {
  return {
    provide: HOME_CHALLENGE,
    useFactory: (): HomeChallenge => {
      const store = inject(HomeStore);
      const launcher = inject(DailyLauncher);
      return {
        card: DailyHomeCardComponent,
        phase: computed(() => homePhaseOf(store.screen(), launcher.starting())),
        gamesPlayed: store.gamesPlayed,
      };
    },
  };
}
