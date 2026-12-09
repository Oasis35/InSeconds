import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlaylistCoverComponent } from '../playlist-cover/playlist-cover.component';

/**
 * L'en-tête de la manche d'un défi sur playlist : la pochette de la playlist, l'étiquette en pointillés « Blind test maison », son nom, « 1 / 5 » et
 * la barre de progression. Il distingue ce mode du défi du jour sans changer la manche, et n'a pas d'« Abandonner » (la partie se reprend toujours).
 */
@Component({
  selector: 'app-play-header',
  imports: [TranslatePipe, PlaylistCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="mt-4 flex items-center gap-3 p-3" style="background:var(--bg-surface);border-radius:var(--radius-card);border:1px solid var(--border-medium)" data-testid="play-header">
      <app-playlist-cover [url]="coverUrl()" class="shrink-0" />
      <div class="min-w-0 flex-1">
        <p class="inline-block rounded-md px-1.5 py-0.5 text-xs font-semibold"
           style="color:var(--text-muted);border:1px dashed var(--border-strong)">{{ 'playlists.play.tag' | translate }}</p>
        <p class="truncate text-[15px]" style="color:var(--text-hi);font-family:var(--font-display)" data-testid="play-header-title">{{ title() }}</p>
      </div>
      <p class="shrink-0 text-sm font-semibold tabular-nums" style="color:var(--text-muted)" data-testid="play-header-count"
         [attr.data-current]="currentIndex() + 1" [attr.data-total]="trackCount()">{{ currentIndex() + 1 }} / {{ trackCount() }}</p>
    </div>
    <div class="mt-3 flex gap-1" aria-hidden="true">
      @for (i of segments(); track i) {
        <div class="flex-1 rounded-full" style="height:3px" [style.background]="i <= currentIndex() ? 'var(--fill-primary)' : 'var(--bg-inactive)'"></div>
      }
    </div>
  `,
})
export class PlayHeaderComponent {
  readonly title = input.required<string>();
  readonly coverUrl = input<string | null>(null);
  /** Index 0-based du morceau en cours. */
  readonly currentIndex = input.required<number>();
  readonly trackCount = input.required<number>();

  protected segments(): number[] {
    return Array.from({ length: this.trackCount() }, (_, i) => i);
  }
}
