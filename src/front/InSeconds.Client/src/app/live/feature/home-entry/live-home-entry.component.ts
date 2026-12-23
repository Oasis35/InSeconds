import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { LiveApi } from '../../data-access/live.api';
import { provideLiveApi } from '../../data-access/live.providers';
import { LIVE_TESTER_PERMISSION } from '../../domain/tester';

/** Le bouton du live tout en bas de l'accueil, défi fait ou non, volontairement brut le temps du test : pour un testeur seulement, et quand le serveur dit le mode ouvert. */
@Component({
  selector: 'app-live-home-entry',
  imports: [RouterLink, TranslatePipe],
  providers: [provideLiveApi()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (open()) {
      <a routerLink="/live" class="mt-(--space-block) flex min-h-11 items-center justify-center rounded-(--radius-button) border border-dashed border-(--text-muted) font-semibold touch-manipulation text-(--text-light)" data-testid="live-entry">{{ 'live.entry' | translate }}</a>
    }
  `,
})
export class LiveHomeEntryComponent {
  private readonly api = inject(LiveApi);
  private readonly session = inject(SessionStore);
  private readonly tester = computed(() => this.session.has(LIVE_TESTER_PERMISSION));
  protected readonly open = signal(false);

  constructor() {
    effect(() => {
      if (!this.tester()) return untracked(() => this.open.set(false));
      untracked(() => void this.api.isOpen().then(open => this.open.set(open)));
    });
  }
}
