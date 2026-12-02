import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { GroupHit, PlayerHit, SearchResults, TrackHit } from '../../../domain/admin-search';

/** Ce que la recherche ouvre : un joueur, un groupe ou un morceau. */
export type SearchPick =
  | { readonly kind: 'player'; readonly hit: PlayerHit }
  | { readonly kind: 'group'; readonly hit: GroupHit }
  | { readonly kind: 'track'; readonly hit: TrackHit };

/**
 * Les résultats de la recherche globale, groupés par type (Joueurs, Groupes, Morceaux) : chaque ligne est un bouton de 44 px qui émet son
 * choix, la page de destination (avec sa feuille de détail) se décide ailleurs. Jamais d'email ici : un joueur n'a que son pseudo.
 */
@Component({
  selector: 'app-search-results',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3', 'data-testid': 'search-results' },
  template: `
    @if (results().players.length > 0) {
      <section [attr.aria-label]="'admin.search.players' | translate" data-testid="search-players">
        <h3 class="px-1 pb-1 text-xs font-semibold" style="color:var(--text-faint)">{{ 'admin.search.players' | translate }}</h3>
        <ul class="flex flex-col">
          @for (hit of results().players; track hit.id) {
            <li><button type="button" class="search-row" data-testid="search-hit-player" (click)="picked.emit({ kind: 'player', hit })">
              <span class="truncate" style="color:var(--text-hi)">{{ hit.pseudo }}</span>
            </button></li>
          }
        </ul>
      </section>
    }
    @if (results().groups.length > 0) {
      <section [attr.aria-label]="'admin.search.groups' | translate" data-testid="search-groups">
        <h3 class="px-1 pb-1 text-xs font-semibold" style="color:var(--text-faint)">{{ 'admin.search.groups' | translate }}</h3>
        <ul class="flex flex-col">
          @for (hit of results().groups; track hit.id) {
            <li><button type="button" class="search-row" data-testid="search-hit-group" (click)="picked.emit({ kind: 'group', hit })">
              <span class="truncate" style="color:var(--text-hi)">{{ hit.name }}</span>
              <span class="shrink-0 text-xs tabular-nums" style="color:var(--text-muted)">{{ 'admin.search.members' | translate: { count: hit.memberCount } }}</span>
            </button></li>
          }
        </ul>
      </section>
    }
    @if (results().tracks.length > 0) {
      <section [attr.aria-label]="'admin.search.tracks' | translate" data-testid="search-tracks">
        <h3 class="px-1 pb-1 text-xs font-semibold" style="color:var(--text-faint)">{{ 'admin.search.tracks' | translate }}</h3>
        <ul class="flex flex-col">
          @for (hit of results().tracks; track hit.id) {
            <li><button type="button" class="search-row" data-testid="search-hit-track" (click)="picked.emit({ kind: 'track', hit })">
              <span class="truncate"><span style="color:var(--text-hi)">{{ hit.artist }}</span> <span style="color:var(--text-muted)">{{ hit.title }}</span></span>
            </button></li>
          }
        </ul>
      </section>
    }
    @if (results().hidden > 0) {
      <p class="px-1 text-xs" style="color:var(--text-muted)" data-testid="search-hidden">{{ 'admin.search.hidden' | translate: { count: results().hidden } }}</p>
    }
  `,
  styles: `
    .search-row { display: flex; width: 100%; min-height: 2.75rem; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0 0.5rem; border-radius: 0.5rem; text-align: left; font-size: 0.875rem; }
    .search-row:hover, .search-row:focus-visible { background: var(--bg-inactive); }
  `,
})
export class SearchResultsComponent {
  readonly results = input.required<SearchResults>();
  readonly picked = output<SearchPick>();
}
