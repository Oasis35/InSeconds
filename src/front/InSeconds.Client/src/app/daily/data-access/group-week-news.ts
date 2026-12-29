import { EnvironmentInjector, Injectable, computed, createEnvironmentInjector, effect, inject, signal, untracked } from '@angular/core';
import { SessionStore } from '../../core/session/session.store';
import { StoragePort } from '../../core/storage/storage.port';
import { GroupWeek, groupWeekSignals } from '../domain/group-week';
import { DailyApi } from './daily.api';
import { provideDailyApi } from './daily.providers';

/** Clé du stockage local : le lundi de la dernière semaine dont le joueur a vu le résultat dans la cloche. */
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

  private readonly session = inject(SessionStore);
  private loading = false;

  readonly week = computed(() => (this.session.isLinked() ? this._week() : null));
  readonly unread = computed(() => {
    const week = this.week();
    return week !== null && week.groups.length > 0 && week.weekStart !== this.seen() && groupWeekSignals(week.weekStart, new Date());
  });

  constructor() {
    effect(() => {
      const linked = this.session.isLinked();
      untracked(() => {
        if (linked) void this.load();
        else this._week.set(null);
      });
    });
  }

  /** À chaque arrivée sur l'accueil : une appli restée ouverte jusqu'au lundi doit voir la nouvelle semaine. */
  refresh(): void {
    if (this.session.isLinked()) void this.load();
  }

  markRead(): void {
    const weekStart = this._week()?.weekStart;
    if (!weekStart) return;
    this.seen.set(weekStart);
    this.storage.set(GROUP_WEEK_SEEN_KEY, weekStart);
  }

  private async load(): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    try {
      this._week.set(await this.api.groupWeek());
    } catch {
      // La cloche s'en passe : la nouvelle reviendra à la prochaine arrivée sur l'accueil.
    } finally {
      this.loading = false;
    }
  }
}
