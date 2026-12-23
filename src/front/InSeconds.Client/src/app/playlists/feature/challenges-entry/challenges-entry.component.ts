import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { GroupNews } from '../../data-access/group-news';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { startPlaylistsHeartbeat } from '../../data-access/playlists-heartbeat';
import { providePlaylistsApi } from '../../data-access/playlists.providers';
import { GroupAlert, pendingAlerts } from '../../domain/group-alert';
import { PLAYLISTS_TESTER_PERMISSION } from '../../domain/tester';

/**
 * « Tes défis » sur l'accueil (entrée `HOME_MODE_ENTRIES`, juste sous le défi du jour) : une ligne par défi de groupe reçu, ouvert et pas encore joué (« Léa te défie », ▶).
 * Sans défi à jouer, rien. C'est elle qui lit les défis de l'accueil : elle les passe à la cloche de l'en-tête (`GroupNews.publish`) et allume le point de l'onglet Groupes.
 * Testeurs seulement, comme les playlists.
 */
@Component({
  selector: 'app-challenges-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, BlockTileComponent],
  providers: [providePlaylistsApi()],
  host: { class: 'block' },
  template: `
    @if (pending().length > 0) {
      <section class="mt-(--space-block)" data-testid="home-challenges">
        <div class="mb-1.5 flex items-center gap-3.5">
          <app-block-tile tone="others" [top]="'playlists.tile.toPlay' | translate" [value]="pending().length" />
          <h2 class="font-(--font-display) text-xl font-extrabold leading-tight text-(--text-hi)">{{ 'playlists.challenges.title' | translate }}</h2>
        </div>
        @for (alert of pending(); track alert.code + ':' + alert.groupId) {
          <div class="mt-2 flex min-h-15 items-center gap-3" data-testid="home-challenge-row">
            <span class="flex size-[42px] shrink-0 items-center justify-center rounded-full border border-(--color-violet) font-(--font-display) text-lg font-extrabold text-(--color-violet)" style="background:rgb(var(--rgb-violet) / 0.14)" aria-hidden="true">{{ initialOf(alert) }}</span>
            <span class="min-w-0 flex-1">
              <span class="line-clamp-2 break-words text-[15px] font-bold leading-tight text-(--text-hi)" data-testid="home-challenge-title">
                {{ (alert.creatorPseudo ? 'playlists.groupAlert.one' : 'playlists.groupAlert.anon') | translate: { pseudo: alert.creatorPseudo } }}
              </span>
              <span class="block truncate text-xs text-(--text-muted)">{{ alert.title }} · {{ alert.groupName }}</span>
            </span>
            <a [routerLink]="['/p', alert.code]" class="flex size-12 shrink-0 items-center justify-center rounded-full touch-manipulation" style="color:var(--text-on-orange);background:var(--fill-primary)"
               [attr.aria-label]="'playlists.groupAlert.play' | translate: { title: alert.title }" data-testid="home-challenge-play">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
            </a>
          </div>
        }
      </section>
    }
  `,
})
export class ChallengesEntryComponent {
  private readonly session = inject(SessionStore);
  private readonly api = inject(PlaylistsApi);
  private readonly chrome = inject(ShellChromeStore);
  private readonly news = inject(GroupNews);

  private readonly visible = computed(() => this.session.has(PLAYLISTS_TESTER_PERMISSION) && this.session.isLinked());
  /** Ceux de la dernière lecture, gardés d'une visite à l'autre : la section ne pousse pas l'accueil à chaque retour. */
  protected readonly pending = computed(() => (this.visible() ? pendingAlerts(this.news.alerts()) : []));

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => void this.load());
      // Déconnexion : la cloche ne garde pas les défis du compte d'avant.
      else untracked(() => this.news.publish([]));
    });
    effect(() => this.chrome.setGroupChallengePending(this.pending().length > 0));
    startPlaylistsHeartbeat(() => {
      if (this.visible()) void this.load();
    });
  }

  /** L'initiale de la pastille : celle du créateur, sinon celle du groupe. */
  protected initialOf(alert: GroupAlert): string {
    return (alert.creatorPseudo ?? alert.groupName).trim().charAt(0).toUpperCase();
  }

  private async load(): Promise<void> {
    const alerts = await this.api.groupChallenges();
    // Une lecture qui échoue (le battement) garde ce qui est affiché.
    if (alerts === null) return;
    this.news.publish(alerts);
    this.news.sync(alerts);
  }
}
