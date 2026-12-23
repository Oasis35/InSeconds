import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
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
  imports: [RouterLink, TranslatePipe, BlockTileComponent],
  providers: [providePlaylistsApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (alerts().length > 0) {
      <a routerLink="/history/groups" class="flex min-h-16 touch-manipulation items-center gap-3.5" data-testid="history-groups">
        @if (toPlay(); as count) { <app-block-tile tone="others" [top]="'playlists.tile.toPlay' | translate" [value]="count" /> }
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-xl font-extrabold leading-tight text-(--text-hi)" [class.slash-title]="toPlay() === 0" style="font-family:var(--font-display);--mk:var(--color-violet)">{{ 'playlists.history.title' | translate }}</span>
          <span class="text-sm text-(--text-muted)" data-testid="history-groups-meta">{{ 'playlists.history.entryMeta' | translate: { ended: ended(), toPlay: toPlay() } }}</span>
        </span>
        <span aria-hidden="true" class="shrink-0 text-[15px] font-bold text-(--text-light)">{{ 'common.see' | translate }} ›</span>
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
