import { EnvironmentInjector, Injectable, computed, createEnvironmentInjector, effect, inject, signal, untracked } from '@angular/core';
import { SessionStore } from '../../core/session/session.store';
import { StoragePort } from '../../core/storage/storage.port';
import { GroupWeek } from '../domain/group-week';
import { DailyApi } from './daily.api';
import { provideDailyApi } from './daily.providers';

/** Clé du stockage local : le lundi de la dernière semaine dont le joueur a ouvert le résultat. */
export const GROUP_WEEK_SEEN_KEY = 'inseconds.groupWeekSeen';

/**
 * La semaine passée des groupes, pour la cloche de l'accueil. Lue pour un compte seulement (un invité n'a pas de groupe). À la racine :
 * l'API du défi est montée ici dans un injecteur à part (elle n'est pas fournie à la racine).
 */
@Injectable({ providedIn: 'root' })
export class GroupWeekNews {
  private readonly storage = inject(StoragePort);
  private readonly api = createEnvironmentInjector(provideDailyApi(), inject(EnvironmentInjector)).get(DailyApi);
  private readonly _week = signal<GroupWeek | null>(null);
  private readonly seen = signal(this.storage.get(GROUP_WEEK_SEEN_KEY));

  readonly week = this._week.asReadonly();
  readonly unread = computed(() => {
    const week = this._week();
    return week !== null && week.groups.length > 0 && week.weekStart !== this.seen();
  });

  constructor() {
    const session = inject(SessionStore);
    effect(() => {
      const linked = session.isLinked();
      untracked(() => {
        if (linked) void this.load();
        else this._week.set(null);
      });
    });
  }

  markRead(): void {
    const weekStart = this._week()?.weekStart;
    if (!weekStart) return;
    this.seen.set(weekStart);
    this.storage.set(GROUP_WEEK_SEEN_KEY, weekStart);
  }

  private async load(): Promise<void> {
    try {
      this._week.set(await this.api.groupWeek());
    } catch {
      // La cloche s'en passe : la nouvelle reviendra à la prochaine ouverture de l'appli.
    }
  }
}
