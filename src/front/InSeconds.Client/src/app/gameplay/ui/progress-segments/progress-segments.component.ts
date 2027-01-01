import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input } from '@angular/core';
import { pressIn } from '../../../ui/motion/motion';
import { trackBar } from '../track-results-list/track-bar';

/** Ce qu'un trait dit d'un morceau déjà répondu. */
export interface SegmentResult {
  readonly position: number;
  readonly artistCorrect: boolean;
  readonly titleCorrect: boolean;
}

/**
 * Les traits de progression d'une partie, un par morceau : vert, rouge ou moitié-moitié une fois le morceau répondu (les couleurs du résultat et
 * du texte partagé), ambre pour celui qu'on joue, éteint pour la suite. Le trait qui prend sa couleur marque le coup une fois.
 */
@Component({
  selector: 'app-progress-segments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex gap-1', 'aria-hidden': 'true' },
  template: `
    @for (segment of segments(); track $index) {
      <div class="flex-1 rounded-full" style="height:3px" [attr.data-motion]="$index === currentIndex() ? 'progress-current' : null" [style.background]="segment"></div>
    }
  `,
})
export class ProgressSegmentsComponent {
  /** Index 0-based du morceau en cours. */
  readonly currentIndex = input.required<number>();
  readonly trackCount = input.required<number>();
  readonly results = input<readonly SegmentResult[]>([]);

  protected readonly segments = computed(() => {
    const answered = new Map(this.results().map(result => [result.position, trackBar(result)]));
    return Array.from({ length: this.trackCount() }, (_, i) =>
      answered.get(i + 1) ?? (i <= this.currentIndex() ? 'var(--fill-primary)' : 'var(--bg-inactive)'));
  });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let known: number | null = null;
    afterRenderEffect(() => {
      const count = this.results().length;
      // Une reprise trouve des traits déjà colorés : seule une réponse donnée ici les fait bouger.
      if (known !== null && count > known) {
        const current = host.querySelector<HTMLElement>('[data-motion="progress-current"]');
        if (current) pressIn(current);
      }
      known = count;
    });
  }
}
