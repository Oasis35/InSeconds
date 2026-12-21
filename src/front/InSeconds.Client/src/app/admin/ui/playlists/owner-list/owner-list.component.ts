import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminPlaylistOwner, normalizeSearch } from '../../../domain/admin-playlist';

/**
 * « Par déposant » : les pseudos de ceux qui ont déposé des playlists, ceux qui en ont le plus en problème d'abord, chacun avec son nombre de playlists et de
 * playlists en problème. Choisir un pseudo filtre l'écran sur ses playlists ; le même bouton le relâche. Un filtre « Avec problèmes » et une recherche de pseudo
 * aident quand ils sont nombreux. Aucune donnée en plus de ce que la liste montre déjà.
 */
@Component({
  selector: 'app-admin-owner-list',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2 px-4 pb-3', 'data-testid': 'admin-owner-list' },
  template: `
    <div class="flex flex-wrap items-center gap-2">
      <label for="owner-search" class="sr-only">{{ 'admin.playlists.ownerSearch' | translate }}</label>
      <input id="owner-search" type="search" [value]="search()" (input)="search.set($any($event.target).value)"
        [placeholder]="'admin.playlists.ownerSearch' | translate" class="app-input w-full sm:w-56 px-3 py-2 rounded-lg text-sm outline-none" />
      <button type="button" data-testid="owner-only-problems" (click)="onlyProblems.set(!onlyProblems())" [attr.aria-pressed]="onlyProblems()"
        class="min-h-11 px-3 rounded-(--radius-button) text-sm cursor-pointer"
        [style.border]="onlyProblems() ? '1px solid var(--text-hi)' : '1px solid var(--border-neutral)'" [style.color]="onlyProblems() ? 'var(--text-hi)' : 'var(--text-muted)'">
        {{ 'admin.playlists.ownersOnlyProblems' | translate }}
      </button>
    </div>
    <ul class="flex flex-col">
      @for (owner of shown(); track owner.pseudo) {
        <li style="border-top:1px solid var(--border-subtle)">
          <button type="button" data-testid="owner-choice" (click)="chosen.emit(selected() === owner.pseudo ? null : owner.pseudo)" [attr.aria-pressed]="selected() === owner.pseudo"
            class="w-full min-h-11 flex items-center justify-between gap-3 text-left cursor-pointer py-2" [style.background]="selected() === owner.pseudo ? 'var(--bg-inactive)' : null">
            <span class="font-medium truncate" style="color:var(--text-hi)">{{ owner.pseudo }}</span>
            <span class="text-xs shrink-0" style="color:var(--text-muted)">
              {{ ('admin.playlists.ownerPlaylists.' + plural(owner.playlists)) | translate: { count: owner.playlists } }}
              @if (owner.problems > 0) { · <b style="color:var(--color-fail)">{{ ('admin.playlists.ownerProblems.' + plural(owner.problems)) | translate: { count: owner.problems } }}</b> }
            </span>
          </button>
        </li>
      } @empty {
        <li class="text-sm py-2" style="color:var(--text-muted)" data-testid="owner-empty">{{ 'admin.playlists.ownersEmpty' | translate }}</li>
      }
    </ul>
  `,
})
export class OwnerListComponent {
  readonly owners = input.required<readonly AdminPlaylistOwner[]>();
  /** Le déposant dont les playlists sont montrées ; `null` pour tous. */
  readonly selected = input<string | null>(null);
  /** Un déposant choisi (ou `null` : le relâcher). */
  readonly chosen = output<string | null>();

  protected plural(count: number): string {
    return count === 1 ? 'one' : 'other';
  }

  protected readonly search = signal('');
  protected readonly onlyProblems = signal(false);
  protected readonly shown = computed(() => {
    const query = normalizeSearch(this.search());
    return this.owners().filter(o => (!this.onlyProblems() || o.problems > 0) && (!query || normalizeSearch(o.pseudo).includes(query)));
  });
}
