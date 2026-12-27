import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { SessionStore } from '../../../core/session/session.store';
import { LiveApi, LiveEntry } from '../../data-access/live.api';
import { provideLiveApi } from '../../data-access/live.providers';
import { joinNames } from '../../domain/live-state';
import { LIVE_TESTER_PERMISSION } from '../../domain/tester';

/** Au-delà, le reste se compte : la ligne tient sur un petit téléphone. */
const MAX_FRIENDS = 2;

const HIDDEN: LiveEntry = { open: false, players: 0, friends: [] };

/** L'entrée du live tout en bas de l'accueil, défi fait ou non : son point rouge, ses amis qui y jouent, sinon combien ils sont (rien pour un seul inconnu : le mode aurait l'air vide). Pour un testeur seulement, et quand le serveur dit le mode ouvert. */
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
        @if (friends(); as who) {
          <!-- Une ligne trop longue coupe les noms, jamais le nombre. -->
          <span class="ml-auto flex min-w-0 gap-1 pl-2 text-(--color-violet)" data-testid="live-entry-players">
            <span class="truncate">{{ who.key ? (who.key | translate: { names: who.names }) : who.names }}</span>
            @if (who.rest) {
              <span class="shrink-0">&ngsp;{{ (who.rest > 1 ? 'live.riders.restMany' : 'live.riders.restOne') | translate: { n: who.rest } }}</span>
            }
          </span>
        } @else if (entry().players > 1) {
          <span class="ml-auto text-(--color-violet)" data-testid="live-entry-players">{{ 'live.playersMany' | translate: { n: entry().players } }}</span>
        }
      </a>
    }
  `,
})
export class LiveHomeEntryComponent {
  private readonly api = inject(LiveApi);
  private readonly session = inject(SessionStore);
  private readonly language = inject(LanguageService);
  private readonly tester = computed(() => this.session.has(LIVE_TESTER_PERMISSION));
  protected readonly entry = signal<LiveEntry>(HIDDEN);

  /** « Léa joue », « Léa et Tom jouent », « Léa, Tom et 5 autres » ; `null` sans ami. */
  protected readonly friends = computed(() => {
    const { friends, players } = this.entry();
    if (!friends.length) return null;
    const names = friends.slice(0, MAX_FRIENDS);
    const rest = players - names.length;
    if (rest > 0) return { key: null, names: names.join(', '), rest };
    return { key: names.length > 1 ? 'live.riders.playingMany' : 'live.riders.playingOne', names: joinNames(names, this.language.current()), rest: 0 };
  });

  constructor() {
    effect(() => {
      if (!this.tester()) return untracked(() => this.entry.set(HIDDEN));
      untracked(() => void this.api.access().then(entry => this.entry.set(entry)));
    });
  }
}
