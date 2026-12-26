import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { LiveApi, LiveEntry } from '../../data-access/live.api';
import { provideLiveApi } from '../../data-access/live.providers';
import { LIVE_TESTER_PERMISSION } from '../../domain/tester';

const HIDDEN: LiveEntry = { open: false, players: 0 };

/** L'entrée du live tout en bas de l'accueil, défi fait ou non : son point rouge et combien y jouent. Pour un testeur seulement, et quand le serveur dit le mode ouvert. */
@Component({
  selector: 'app-live-home-entry',
  imports: [RouterLink, TranslatePipe],
  providers: [provideLiveApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (entry().open) {
      <a routerLink="/live" class="mt-(--space-block) flex min-h-14 items-center gap-2.5 rounded-(--radius-button) border border-(--color-live) px-4 font-bold touch-manipulation text-(--text-hi)" data-testid="live-entry">
        <span class="size-2 shrink-0 rounded-full bg-(--color-live)" aria-hidden="true"></span>
        {{ 'live.title' | translate }}
        @if (entry().players; as players) {
          <span class="ml-auto text-(--color-violet)" data-testid="live-entry-players">{{ (players === 1 ? 'live.playersOne' : 'live.playersMany') | translate: { n: players } }}</span>
        }
      </a>
    }
  `,
})
export class LiveHomeEntryComponent {
  private readonly api = inject(LiveApi);
  private readonly session = inject(SessionStore);
  private readonly tester = computed(() => this.session.has(LIVE_TESTER_PERMISSION));
  protected readonly entry = signal<LiveEntry>(HIDDEN);

  constructor() {
    effect(() => {
      if (!this.tester()) return untracked(() => this.entry.set(HIDDEN));
      untracked(() => void this.api.access().then(entry => this.entry.set(entry)));
    });
  }
}
