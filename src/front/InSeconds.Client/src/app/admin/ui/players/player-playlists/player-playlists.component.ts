import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PlayerPlaylists } from '../../../domain/player-modes';

/** Les lignes derrière la carte « Playlists » d'un joueur : ses défis, qui mènent à leur fiche, puis ses parties des 30 derniers jours. */
@Component({
  selector: 'app-player-playlists',
  imports: [DatePipe, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-6 text-sm' },
  template: `
    @if (playlists(); as found) {
      @if (found.playlists.length > 0) {
        <section>
          <h3 class="mb-1.5 text-xs text-(--text-muted)">{{ 'admin.players.playlists.his' | translate }}</h3>
          <ul class="flex flex-col">
            @for (playlist of found.playlists; track playlist.id) {
              <li style="border-top:1px solid var(--border-subtle)">
                <a routerLink="/admin/playlists" [queryParams]="{ playlist: playlist.id }" class="flex min-h-11 items-center gap-3 py-2 hover:underline" data-testid="player-playlist">
                  <span class="min-w-0 flex-1 wrap-anywhere text-(--text-hi)">{{ playlist.title }}</span>
                  <span class="shrink-0 text-right text-(--text-light) tabular-nums">
                    {{ 'admin.players.playlists.challenges.' + form(playlist.challenges) | translate: { count: playlist.challenges } }} ·
                    {{ 'admin.players.playlists.games.' + form(playlist.games) | translate: { count: playlist.games } }}
                  </span>
                  <span class="shrink-0 text-(--text-light)" aria-hidden="true">›</span>
                </a>
              </li>
            }
          </ul>
        </section>
      }
      <section>
        <h3 class="mb-1.5 text-xs text-(--text-muted)">{{ 'admin.players.recentGames' | translate }}</h3>
        <ul class="flex flex-col">
          @for (game of found.recent; track $index) {
            <li class="flex items-baseline gap-3 py-2" style="border-top:1px solid var(--border-subtle)" data-testid="player-playlist-game">
              <span class="min-w-0 flex-1 wrap-anywhere text-(--text-hi)">{{ game.title }}@if (game.creator) {<span class="text-(--text-light)"> · {{ game.creator }}</span>}</span>
              <span class="shrink-0 text-(--text-light) tabular-nums">{{ game.startedAt | date: 'dd/MM' }}</span>
              <span class="min-w-22 shrink-0 text-right tabular-nums" [class]="game.score === null ? 'text-(--text-light)' : 'text-(--text-hi)'">{{ game.score === null ? ('admin.players.status.' + game.status | translate) : number().format(game.score) }}</span>
            </li>
          } @empty {
            <li class="text-(--text-muted)" data-testid="player-playlist-empty">{{ 'admin.players.historyEmpty' | translate }}</li>
          }
        </ul>
      </section>
    }
  `,
})
export class PlayerPlaylistsComponent {
  readonly playlists = input.required<PlayerPlaylists | null>();
  readonly lang = input('fr');

  protected readonly number = computed(() => new Intl.NumberFormat(this.lang()));
  private readonly plural = computed(() => new Intl.PluralRules(this.lang()));

  /** Le suffixe de la clé : zéro est un pluriel en anglais, un singulier en français. */
  protected form(count: number): 'one' | 'other' {
    return this.plural().select(count) === 'one' ? 'one' : 'other';
  }
}
