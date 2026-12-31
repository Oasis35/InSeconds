import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { formatDay } from '../../../domain/challenge';
import { ARTIST_TRACKS_SHOWN, ArtistTrack, ArtistTracksState, Candidate, artistTrackKey } from '../../../domain/candidates';

/**
 * Les morceaux à comparer à un candidat : ceux de son artiste au pool, les proches d'abord (encadrés), chacun avec son ▶. La même liste dans le
 * détail déplié (PC) et dans la fenêtre « Comparer » (téléphone). Aucune pochette (piège 47).
 */
@Component({
  selector: 'app-candidate-artist-tracks',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="p-2 rounded-(--radius-card)" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="artist-tracks">
      <p class="px-2 pb-1 text-xs text-(--text-muted)">{{ (candidate().artistPoolTrackCount > 0 ? 'admin.candidates.artist.heading' : 'admin.candidates.artist.nonePool') | translate: { artist: candidate().artist, count: candidate().artistPoolTrackCount } }}</p>
      @if (state()?.status === 'error') {
        <p class="px-2 text-sm text-(--text-error)" role="alert">
          {{ 'admin.candidates.artist.error' | translate }}
          <button type="button" class="underline min-h-11 px-1 cursor-pointer" (click)="needed.emit()" data-testid="artist-tracks-retry">{{ 'admin.candidates.artist.retry' | translate }}</button>
        </p>
      } @else if (state()?.status !== 'ready') {
        <p class="px-2 py-2 text-sm text-(--text-muted)" role="status">{{ 'admin.candidates.artist.loading' | translate }}</p>
      }
      <ul class="flex flex-col gap-1">
        @for (t of shown(); track key(t)) {
          <li class="flex items-center gap-2.5 px-2 py-1 rounded-(--radius-button)" [style.border]="'1px solid ' + (t.match ? 'var(--color-warn)' : 'transparent')" data-testid="artist-track">
            <button type="button" class="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full shrink-0 cursor-pointer" (click)="listen.emit(t)"
              style="color:var(--color-accent-2);border:1px solid rgb(var(--rgb-accent-2) / 0.4)" data-testid="artist-track-listen"
              [attr.aria-label]="(isPlaying(t) ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle') | translate">{{ isPlaying(t) ? '❚❚' : '▶' }}</button>
            <span class="min-w-0 flex flex-col">
              <span class="text-sm line-clamp-2 lg:line-clamp-1 text-(--text-hi)">@if (t.artist !== candidate().artist && t.match === 'recording') {{{ t.artist }} · }{{ t.title }}</span>
              <span class="text-xs text-(--text-muted)">
                @if (t.releaseYear !== null) { {{ t.releaseYear }} · }
                @if (t.inSas) {
                  {{ 'admin.candidates.artist.inSas' | translate }}
                } @else if (t.lastUsedDate) {
                  {{ 'admin.candidates.artist.lastUsed' | translate: { date: day(t.lastUsedDate) } }}
                } @else {
                  {{ (t.usageCount > 0 ? 'admin.candidates.artist.used' : 'admin.candidates.artist.neverUsed') | translate }}
                }
                @if (t.match) {
                  <span class="block lg:inline" style="color:var(--color-warn)"><span class="hidden lg:inline"> · </span>{{ (t.match === 'title' ? 'admin.candidates.artist.sameTitle' : 'admin.candidates.artist.sameRecording') | translate }}</span>
                }
                @if (failedKey() === key(t)) {
                  <span class="text-(--text-error)" role="alert"> · {{ 'admin.candidates.listenFailed' | translate }}</span>
                }
              </span>
            </span>
          </li>
        }
      </ul>
      @if (hidden() > 0) {
        <button type="button" class="min-h-11 px-2 text-sm underline cursor-pointer text-(--text-muted)" (click)="expanded.set(true)" data-testid="artist-tracks-all">
          {{ 'admin.candidates.artist.showAll' | translate: { count: tracks().length } }}
        </button>
      }
    </div>
  `,
})
export class CandidateArtistTracksComponent {
  readonly candidate = input.required<Candidate>();
  /** `null` : pas encore demandée. */
  readonly state = input<ArtistTracksState | null>(null);
  readonly activeKey = input<string | null>(null);
  readonly playing = input(false);
  readonly failedKey = input<string | null>(null);
  readonly listen = output<ArtistTrack>();
  /** La liste n'a pas encore été lue, ou sa lecture a échoué et l'admin réessaie. */
  readonly needed = output<void>();

  protected readonly expanded = signal(false);
  protected readonly tracks = computed(() => this.state()?.tracks ?? []);
  protected readonly shown = computed(() => (this.expanded() ? this.tracks() : this.tracks().slice(0, ARTIST_TRACKS_SHOWN)));
  protected readonly hidden = computed(() => this.tracks().length - this.shown().length);
  protected key = artistTrackKey;
  protected day = formatDay;

  constructor() {
    effect(() => {
      if (this.state() === null) untracked(() => this.needed.emit());
    });
  }

  protected isPlaying(track: ArtistTrack): boolean {
    return this.playing() && this.activeKey() === artistTrackKey(track);
  }
}
