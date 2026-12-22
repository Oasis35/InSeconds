import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminPoolTrack } from '../../../domain/admin-playlist';
import { trackTone } from '../track-tone';

/**
 * Les morceaux ajoutés à la main au pool d'une playlist, avec l'état de leur extrait et, pour un muet qui en a une, sa version jouable ; filtrables sur les muets sans
 * solution. Ni pochette ni audio.
 */
@Component({
  selector: 'app-playlist-pool',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-1' },
  template: `
    <button type="button" class="self-start min-h-11 px-3 rounded-(--radius-button) text-sm cursor-pointer" data-testid="detail-pool-silent-only" [attr.aria-pressed]="silentOnly()" (click)="silentOnly.set(!silentOnly())"
      [style.background]="silentOnly() ? 'var(--bg-inactive)' : null" [style.border]="silentOnly() ? '1px solid var(--text-hi)' : '1px solid var(--border-neutral)'" [style.color]="silentOnly() ? 'var(--text-hi)' : 'var(--text-muted)'">
      {{ 'admin.playlists.detail.silentOnly' | translate }}
    </button>
    @if (shown().length === 0) {
      <p class="text-sm" role="status" style="color:var(--text-muted)" data-testid="detail-pool-none">{{ 'admin.playlists.detail.muted.none' | translate }}</p>
    }
    <ul class="flex flex-col" data-testid="detail-pool">
      @for (track of shown(); track $index) {
        <li class="flex flex-col gap-0.5 py-2 text-sm" style="border-top:1px solid var(--border-subtle)">
          <span class="flex items-center justify-between gap-2">
            <span class="min-w-0 truncate">{{ track.artist }} · {{ track.title }}</span>
            <span class="shrink-0 text-xs font-semibold" [style.color]="tone(track.state)">{{ 'admin.playlists.poolState.' + track.state | translate }}</span>
          </span>
          @if (track.state === 'replaced') {
            <span class="text-xs truncate" style="color:var(--text-muted)" data-testid="pool-replacement">
              → {{ track.replacementArtist }} · {{ track.replacementTitle }}
              @if (track.replacementKind) { · {{ 'admin.playlists.substitution.' + track.replacementKind | translate }} }
            </span>
          }
        </li>
      }
    </ul>
  `,
})
export class PlaylistPoolComponent {
  readonly tracks = input.required<readonly AdminPoolTrack[]>();

  protected readonly tone = trackTone;
  /** Le filtre : seulement les muets sans solution. */
  protected readonly silentOnly = signal(false);
  protected readonly shown = computed(() => (this.silentOnly() ? this.tracks().filter(t => t.state === 'silent') : this.tracks()));
}
