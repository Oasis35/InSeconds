import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { PlaylistCoverComponent } from '../playlist-cover/playlist-cover.component';
import { ProgressSegmentsComponent, SegmentResult } from '../../../gameplay/ui/progress-segments/progress-segments.component';

/**
 * L'en-tête de la manche d'un défi sur playlist, sous le logo : la pochette de la playlist (52 px), son nom, « 1 / 5 » au bout de la ligne et,
 * sous eux, la barre de progression qui va de la pochette au bord droit. Il distingue ce mode du défi du jour (dont la tuile de la date prend la
 * place de la pochette) sans changer la manche.
 */
@Component({
  selector: 'app-play-header',
  imports: [PlaylistCoverComponent, ProgressSegmentsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="mt-1.5 flex items-center gap-3" data-testid="play-header">
      <app-playlist-cover [url]="coverUrl()" [size]="52" class="shrink-0" />
      <div class="min-w-0 flex-1 flex flex-col gap-2.5">
        <div class="flex items-center gap-2">
          <p class="min-w-0 truncate text-base font-bold" style="color:var(--text-hi);font-family:var(--font-display)" data-testid="play-header-title">{{ title() }}</p>
          <p class="ml-auto shrink-0 text-[15px] font-semibold tabular-nums text-(--text-muted)" data-testid="play-header-count"
             [attr.data-current]="currentIndex() + 1" [attr.data-total]="trackCount()">{{ currentIndex() + 1 }} / {{ trackCount() }}</p>
        </div>
        <app-progress-segments [currentIndex]="currentIndex()" [trackCount]="trackCount()" [results]="results()" />
      </div>
    </div>
  `,
})
export class PlayHeaderComponent {
  readonly title = input.required<string>();
  readonly coverUrl = input<string | null>(null);
  /** Index 0-based du morceau en cours. */
  readonly currentIndex = input.required<number>();
  readonly trackCount = input.required<number>();
  /** Les morceaux déjà répondus : leurs traits prennent la couleur du résultat. */
  readonly results = input<readonly SegmentResult[]>([]);
}
