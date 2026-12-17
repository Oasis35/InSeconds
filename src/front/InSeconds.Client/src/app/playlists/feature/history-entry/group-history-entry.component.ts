import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { providePlaylistsApi } from '../../data-access/playlists.providers';
import { GroupAlert, pendingAlerts } from '../../domain/group-alert';
import { PLAYLISTS_TESTER_PERMISSION } from '../../domain/tester';

/**
 * La carte « Défis de groupe » de la page Historique (entrée `HISTORY_ENTRIES` du domaine) : le nombre de défis terminés et de défis à jouer, et l'entrée de la page `/history/groups`.
 * Elle ne s'affiche qu'à un testeur qui a au moins un défi de groupe (un groupe reste privé : la liste ne rend que les siens).
 */
@Component({
  selector: 'app-group-history-entry',
  imports: [RouterLink, TranslatePipe],
  providers: [providePlaylistsApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (alerts().length > 0) {
      <a routerLink="/history/groups" class="flex min-h-16 touch-manipulation items-center gap-3.5 px-4" data-testid="history-groups"
         style="background:var(--bg-surface);border:1px solid var(--border-medium);border-radius:var(--radius-card)">
        <span aria-hidden="true" class="flex size-10 shrink-0 items-center justify-center rounded-full" style="border:1.5px solid var(--color-violet);color:var(--color-violet)">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>
        </span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-[15px] font-semibold" style="color:var(--text-hi)">{{ 'playlists.history.title' | translate }}</span>
          <span class="text-xs" style="color:var(--text-muted)" data-testid="history-groups-meta">{{ 'playlists.history.entryMeta' | translate: { ended: ended(), toPlay: toPlay() } }}</span>
        </span>
        <span aria-hidden="true" style="color:var(--text-muted)">›</span>
      </a>
    }
  `,
})
export class GroupHistoryEntryComponent {
  private readonly session = inject(SessionStore);
  private readonly api = inject(PlaylistsApi);

  protected readonly alerts = signal<readonly GroupAlert[]>([]);
  protected readonly ended = computed(() => this.alerts().filter(alert => !alert.isActive).length);
  protected readonly toPlay = computed(() => pendingAlerts(this.alerts()).length);

  constructor() {
    effect(() => {
      if (this.session.has(PLAYLISTS_TESTER_PERMISSION) && this.session.isLinked()) untracked(() => void this.load());
    });
  }

  private async load(): Promise<void> {
    const alerts = await this.api.groupChallenges();
    if (alerts !== null) this.alerts.set(alerts);
  }
}
