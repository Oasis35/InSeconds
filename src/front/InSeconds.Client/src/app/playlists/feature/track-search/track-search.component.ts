import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { ButtonComponent } from '../../../ui/button/button.component';
import { PreviewPlayButtonComponent } from '../../ui/preview-play-button/preview-play-button.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { SearchHit } from '../../domain/challenge';

/** La phrase de chaque panne de recherche. */
const SEARCH_ERRORS = {
  too_many_requests: 'errors.common.too_many_requests',
  deezer_unavailable: 'errors.playlists.deezer_unavailable',
  error: 'playlists.compose.searchFailed',
} as const;

type SearchState = 'idle' | 'loading' | 'done' | 'failed';

/**
 * La recherche d'un morceau chez Deezer, avec ▶ pour écouter l'extrait (30 s, jamais gardé) et un bouton par résultat (« Ajouter » ou « Choisir ») : l'écran
 * d'édition d'une playlist et le panneau « Remplacer » s'en servent. `initialQuery` lance la recherche tout de suite (le titre sans extrait, pour trouver
 * une autre version). Aucune pochette n'est montrée et le texte cherché n'est ni gardé ni remonté.
 */
@Component({
  selector: 'app-track-search',
  imports: [TranslatePipe, ButtonComponent, PreviewPlayButtonComponent],
  providers: [AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="flex gap-2" (submit)="$event.preventDefault(); search()">
      <input type="text" class="app-input min-w-0 flex-1" [attr.aria-label]="'playlists.compose.searchLabel' | translate" [placeholder]="'playlists.compose.placeholder' | translate"
             autocomplete="off" spellcheck="false" maxlength="100" [attr.data-testid]="prefix() + '-query'" [value]="query()" (input)="query.set($any($event.target).value)" />
      <button appButton type="submit" variant="neutral" [disabled]="state() === 'loading'" [attr.data-testid]="prefix() + '-search'">{{ 'playlists.compose.search' | translate }}</button>
    </form>
    @if (error(); as key) {
      <p class="mt-2 text-sm" style="color:var(--text-error)" role="alert" [attr.data-testid]="prefix() + '-error'">{{ key | translate }}</p>
    }
    @switch (state()) {
      @case ('loading') {
        <p class="mt-3 text-sm" style="color:var(--text-muted)">{{ 'playlists.compose.searching' | translate }}</p>
      }
      @case ('done') {
        @if (hits().length === 0) {
          <p class="mt-3 text-sm" style="color:var(--text-muted)" [attr.data-testid]="prefix() + '-empty'">{{ 'playlists.compose.empty' | translate }}</p>
        } @else {
          <ul class="mt-2">
            @for (hit of hits(); track hit.deezerTrackId) {
              <li class="flex items-center gap-2 py-2" style="border-top:1px solid var(--border-medium)" [attr.data-testid]="prefix() + '-hit'">
                <app-preview-play-button [playing]="player.playingKey() === key(hit)" [attr.data-testid]="prefix() + '-listen'"
                                         [label]="(player.playingKey() === key(hit) ? 'playlists.compose.pause' : 'playlists.compose.listen') | translate" (toggled)="listen(hit)" />
                <span class="min-w-0 flex-1 text-left">
                  <span class="block truncate text-[15px]" style="color:var(--text-hi)">{{ hit.title }}</span>
                  <span class="block truncate text-sm" style="color:var(--text-muted)">{{ hit.artist }}</span>
                </span>
                @if (excluded().has(hit.deezerTrackId)) {
                  <span class="shrink-0 px-2 text-sm" style="color:var(--text-muted)" [attr.data-testid]="prefix() + '-added'">{{ 'playlists.compose.added' | translate }}</span>
                } @else {
                  <button appButton type="button" variant="neutral" [disabled]="disabled()" [attr.data-testid]="prefix() + '-' + pickName()" (click)="pick(hit)">{{ actionLabel() | translate }}</button>
                }
              </li>
            }
          </ul>
        }
      }
    }
  `,
})
export class TrackSearchComponent implements OnInit {
  protected readonly player = inject(AudioPreviewPlayer);
  private readonly api = inject(PlaylistsApi);

  /** Le texte cherché d'emblée (recherche lancée à l'ouverture si non vide). */
  readonly initialQuery = input('');
  /** Les morceaux déjà dans la liste : ils montrent « ✓ Ajouté » au lieu du bouton. */
  readonly excluded = input<ReadonlySet<number>>(new Set());
  /** Le libellé (clé de traduction) du bouton de chaque résultat. */
  readonly actionLabel = input('playlists.compose.add');
  /** Les boutons sont éteints (liste pleine). */
  readonly disabled = input(false);
  /** Le début des `data-testid` (`compose-query`, `compose-hit`…) et le nom de celui du bouton de chaque résultat. */
  readonly prefix = input('search');
  readonly pickName = input('pick');
  readonly picked = output<SearchHit>();

  protected readonly query = signal('');
  protected readonly state = signal<SearchState>('idle');
  protected readonly hits = signal<readonly SearchHit[]>([]);
  protected readonly error = signal<string | null>(null);

  private searching = false;

  ngOnInit(): void {
    this.query.set(this.initialQuery());
    if (this.initialQuery().trim().length >= 2) void this.search();
  }

  protected key(hit: SearchHit): string {
    return `hit-${hit.deezerTrackId}`;
  }

  protected async search(): Promise<void> {
    const text = this.query().trim();
    if (this.searching || text.length < 2) return;
    this.searching = true;
    this.player.stop();
    this.state.set('loading');
    this.error.set(null);
    const outcome = await this.api.searchTracks(text);
    this.searching = false;
    if (outcome.kind === 'ok') {
      this.hits.set(outcome.hits);
      this.state.set('done');
    } else {
      this.hits.set([]);
      this.state.set('failed');
      this.error.set(SEARCH_ERRORS[outcome.kind]);
    }
  }

  protected listen(hit: SearchHit): void {
    // L'adresse de l'extrait est signée et périssable : on joue celle que la recherche vient de rendre.
    void this.player.listen(this.key(hit), () => Promise.resolve(hit.previewUrl));
  }

  protected pick(hit: SearchHit): void {
    this.player.stop();
    this.picked.emit(hit);
  }
}
