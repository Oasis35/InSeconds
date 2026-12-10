import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { LostTrack, SearchHit, lostTrackQuery } from '../../domain/challenge';

export interface TrackSearchData {
  /** Le code du défi dont le pool reçoit le morceau. */
  readonly code: string;
  /** Le morceau perdu qu'on cherche (tel que Spotify le nomme). */
  readonly lost: LostTrack;
}

/** La phrase de chaque panne de recherche (une panne de Deezer se dit autrement qu'un échec quelconque). */
const SEARCH_ERRORS = {
  too_many_requests: 'errors.common.too_many_requests',
  deezer_unavailable: 'errors.playlists.deezer_unavailable',
  error: 'playlists.lost.searchFailed',
} as const;

/** La phrase de chaque refus d'ajout. */
const ADD_ERRORS = {
  too_many_requests: 'errors.common.too_many_requests',
  track_not_playable: 'errors.playlists.track_not_playable',
  additions_limit_reached: 'errors.playlists.additions_limit_reached',
  deezer_unavailable: 'errors.playlists.deezer_unavailable',
  error: 'playlists.lost.addFailed',
} as const;

type SearchState = 'loading' | 'done' | 'failed';

/**
 * La recherche d'un morceau perdu de Spotify chez Deezer, dans un panneau bas : le champ commence par « Artiste Titre », chaque résultat s'écoute (▶, l'extrait
 * de 30 s, jamais gardé) et s'ajoute (« Ajouter »), sans pochette. Se ferme sur `true` quand un morceau est ajouté, sur rien sinon.
 */
@Component({
  selector: 'app-track-search-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  providers: [AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.lost.searchTitle' | translate">
      <form class="flex gap-2" (submit)="$event.preventDefault(); search()">
        <input type="text" class="app-input min-w-0 flex-1" [attr.aria-label]="'playlists.lost.searchLabel' | translate" autocomplete="off" spellcheck="false" maxlength="100"
               data-testid="lost-query" [value]="query()" (input)="query.set($any($event.target).value)" />
        <button appButton type="submit" variant="neutral" [disabled]="state() === 'loading'" data-testid="lost-search">{{ 'playlists.lost.search' | translate }}</button>
      </form>

      @if (error(); as key) {
        <p class="mt-2 text-sm" style="color:var(--text-error)" role="alert" data-testid="lost-error">{{ key | translate }}</p>
      }
      @switch (state()) {
        @case ('loading') {
          <p class="mt-3 text-sm" style="color:var(--text-muted)">{{ 'playlists.lost.searching' | translate }}</p>
        }
        @case ('done') {
          @if (hits().length === 0) {
            <p class="mt-3 text-sm" style="color:var(--text-muted)" data-testid="lost-empty">{{ 'playlists.lost.empty' | translate }}</p>
          } @else {
            <ul class="mt-2">
              @for (hit of hits(); track hit.deezerTrackId) {
                <li class="flex items-center gap-2 py-2" style="border-top:1px solid var(--border-medium)" data-testid="lost-hit">
                  <button type="button" class="flex shrink-0 items-center justify-center rounded-full" style="width:44px;height:44px;border:1px solid var(--color-accent-2);color:var(--color-accent-2)"
                          [attr.aria-label]="(player.playingKey() === key(hit) ? 'playlists.lost.pause' : 'playlists.lost.listen') | translate" [attr.aria-pressed]="player.playingKey() === key(hit)"
                          data-testid="lost-listen" (click)="listen(hit)">
                    @if (player.playingKey() === key(hit)) {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
                    } @else {
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
                    }
                  </button>
                  <span class="min-w-0 flex-1 text-left">
                    <span class="block truncate text-[15px]" style="color:var(--text-hi)">{{ hit.title }}</span>
                    <span class="block truncate text-sm" style="color:var(--text-muted)">{{ hit.artist }}</span>
                  </span>
                  <button appButton type="button" variant="neutral" [disabled]="adding() !== null" data-testid="lost-add" (click)="add(hit)">
                    {{ (adding() === hit.deezerTrackId ? 'playlists.lost.adding' : 'playlists.lost.add') | translate }}
                  </button>
                </li>
              }
            </ul>
          }
        }
      }
    </app-modal-frame>
  `,
})
export class TrackSearchSheetComponent {
  protected readonly data = inject<TrackSearchData>(DIALOG_DATA);
  protected readonly player = inject(AudioPreviewPlayer);
  private readonly api = inject(PlaylistsApi);
  private readonly ref = inject<DialogRef<boolean>>(DialogRef);

  protected readonly query = signal(lostTrackQuery(this.data.lost));
  protected readonly state = signal<SearchState>('loading');
  protected readonly hits = signal<readonly SearchHit[]>([]);
  /** La clé de traduction de la dernière panne, `null` sans panne. */
  protected readonly error = signal<string | null>(null);
  /** Le morceau en cours d'ajout. */
  protected readonly adding = signal<number | null>(null);

  constructor() {
    // La recherche part dès l'ouverture, avec « Artiste Titre ».
    afterNextRender(() => void this.search());
  }

  protected key(hit: SearchHit): string {
    return `hit-${hit.deezerTrackId}`;
  }

  protected async search(): Promise<void> {
    if (this.pending) return;
    this.pending = true;
    this.player.stop();
    this.state.set('loading');
    this.error.set(null);
    const outcome = await this.api.search(this.data.code, this.query());
    this.pending = false;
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

  protected async add(hit: SearchHit): Promise<void> {
    if (this.adding() !== null) return;
    this.player.stop();
    this.adding.set(hit.deezerTrackId);
    this.error.set(null);
    const outcome = await this.api.addTrack(this.data.code, hit, this.data.lost);
    this.adding.set(null);
    if (outcome.kind === 'ok') {
      this.ref.close(true);
      return;
    }
    this.error.set(ADD_ERRORS[outcome.kind]);
  }

  /** Une recherche est en cours : un second envoi attend la fin du premier. */
  private pending = false;
}
