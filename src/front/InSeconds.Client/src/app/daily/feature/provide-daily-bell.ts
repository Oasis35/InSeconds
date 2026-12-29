import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { BELL_NEWS } from '../../core/shell/header-bell/bell-parts';

/** Pose la semaine des groupes dans la cloche de l'accueil, chargée à la demande (rien dans le bundle initial). */
export function provideDailyBell(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: BELL_NEWS, useValue: { permission: null, load: () => import('./bell-news/group-week-bell-news').then(m => m.GroupWeekBellNews) }, multi: true },
  ]);
}
