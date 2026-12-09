import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ButtonComponent } from '../../../ui/button/button.component';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';

/** Le droit qui réserve le mode aux testeurs, le temps du lancement (`players.tester`). */
export const PLAYLISTS_TESTER_PERMISSION = 'players.tester';

/**
 * La tuile « Blind test maison » de l'accueil (entrée `HOME_MODE_ENTRIES`, après la carte amis) : le défi du jour avec sa propre playlist,
 * jouable quand on veut. Au lancement, elle ne s'affiche qu'aux testeurs ; l'écran de création arrive à part.
 */
@Component({
  selector: 'app-playlists-home-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, RouterLink, TranslatePipe, SecondsPipe],
  host: { class: 'block' },
  template: `
    @if (visible()) {
      <section class="mt-3 rounded-(--radius-card) border border-(--border-medium) bg-(--bg-surface) p-[18px] backdrop-blur" data-testid="playlists-tile">
        <div class="flex items-center justify-between">
          <span class="text-sm text-(--text-muted)">{{ 'playlists.tile.label' | translate }}</span>
          <span class="rounded-full border border-(--text-hi) px-2.5 py-0.5 text-xs text-(--text-hi)">{{ 'playlists.tile.badge' | translate }}</span>
        </div>
        <h2 class="mb-2 mt-2.5 font-(--font-display) text-2xl leading-tight text-(--text-hi)">{{ 'playlists.tile.title' | translate }}</h2>
        <p class="mb-4 text-[15px] leading-snug text-(--text-light)">
          {{ 'playlists.tile.bodyBefore' | translate }} <span class="whitespace-nowrap text-(--color-accent-2)">{{ 0.5 | appSeconds }}</span>{{ 'playlists.tile.bodyAfter' | translate }}
        </p>
        <a appButton variant="accent" [block]="true" routerLink="/playlists/new" data-testid="playlists-tile-cta">{{ 'playlists.tile.cta' | translate }}</a>
      </section>
    }
  `,
})
export class PlaylistsHomeEntryComponent {
  private readonly session = inject(SessionStore);
  protected readonly visible = computed(() => this.session.has(PLAYLISTS_TESTER_PERMISSION));
}
