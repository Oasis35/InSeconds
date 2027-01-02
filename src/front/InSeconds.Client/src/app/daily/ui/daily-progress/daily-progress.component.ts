import { Component, computed, inject, input, ChangeDetectionStrategy } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ProgressSegmentsComponent, SegmentResult } from '../../../gameplay/ui/progress-segments/progress-segments.component';

/** En-tête « en partie » du défi du jour : la tuile de la date, « Défi du jour », « 3 / 5 » au bout de la ligne et les segments de progression. */
@Component({
  selector: 'app-daily-progress',
  imports: [TranslatePipe, ProgressSegmentsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './daily-progress.component.html',
})
export class DailyProgressComponent {
  private readonly translate = inject(TranslateService);
  /** Index 0-based du morceau en cours. */
  readonly currentIndex = input.required<number>();
  readonly trackCount = input.required<number>();
  /** Les morceaux déjà répondus : leurs traits prennent la couleur du résultat. */
  readonly results = input<readonly SegmentResult[]>([]);
  /** Le jour UTC du défi, `aaaa-mm-jj` (donné par la page : `ui` ne lit ni l'horloge ni `core`). */
  readonly day = input.required<string>();

  private readonly date = computed(() => {
    const [y, m, d] = this.day().split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  });
  protected readonly dayOfMonth = computed(() => this.date().getUTCDate());
  protected readonly month = computed(() =>
    new Intl.DateTimeFormat(this.translate.currentLang() || 'fr', { month: 'short', timeZone: 'UTC' }).format(this.date()));
}
