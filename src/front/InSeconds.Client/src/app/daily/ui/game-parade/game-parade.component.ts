import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, input, output, signal } from '@angular/core';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { fadeAway, parade } from '../../../ui/motion/motion';
import { TrackResultRow } from '../../../gameplay/ui/track-results-list/track-results-list.component';

/**
 * La fin du défi, devant l'accueil : les morceaux défilent avec leurs points pendant que le total grimpe (moins de quatre secondes), puis tout s'efface
 * sur la carte du résultat. Un toucher ou une touche du clavier passe tout de suite à la fin. C'est un décor : les lecteurs d'écran lisent la page dessous.
 */
@Component({
  selector: 'app-game-parade',
  imports: [PointsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fixed inset-0 z-40 flex flex-col items-center justify-center gap-8 touch-manipulation cursor-pointer', style: 'background:var(--bg-page)',
    'aria-hidden': 'true', 'data-testid': 'game-parade', '(click)': 'end()', '(document:keydown)': 'end()',
  },
  template: `
    <p class="tabular-nums leading-none text-(--text-hi)" style="font-family:var(--font-score);font-size:4rem;font-weight:900;letter-spacing:-0.02em" data-testid="parade-total">{{ total() | appPoints }}</p>
    <div class="relative h-64 w-full max-w-lg overflow-x-clip">
      @for (row of rows(); track row.position) {
        <div class="absolute inset-0 flex flex-col items-center gap-3 px-5 text-center opacity-0" data-motion="parade-card" data-testid="parade-card">
          @if (row.coverUrl; as cover) {
            <img [src]="cover" alt="" width="144" height="144" class="h-36 w-36 rounded-full" [style.box-shadow]="ring(row)" />
          } @else {
            <span class="h-36 w-36 rounded-full bg-[rgb(var(--rgb-text)/0.08)]" [style.box-shadow]="ring(row)"></span>
          }
          <span class="flex max-w-full flex-col">
            <b class="truncate text-lg text-(--text-hi)">{{ row.artist }}</b>
            <span class="truncate text-sm text-(--text-muted)">{{ row.title }}</span>
          </span>
          <span class="text-xl font-bold tabular-nums" style="font-family:var(--font-score)" [style.color]="row.score ? 'var(--color-accent-3)' : 'var(--color-fail)'">+{{ row.score ?? 0 | appPoints }}</span>
        </div>
      }
    </div>
  `,
})
export class GameParadeComponent {
  readonly rows = input.required<readonly TrackResultRow[]>();
  /** Le défilé est fini : la page dessous peut arriver, pendant qu'il s'efface. */
  readonly landed = output<void>();
  /** Il est effacé : à retirer. */
  readonly closed = output<void>();

  protected readonly total = signal(0);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private stop: () => void = () => undefined;
  private ended = false;

  constructor() {
    afterNextRender(() => {
      const rows = this.rows();
      this.stop = parade({
        cards: Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-motion="parade-card"]')),
        points: rows.map(row => row.score ?? 0),
        missed: rows.map(row => !row.artistCorrect && !row.titleCorrect),
        onTotal: total => this.total.set(total),
        onEnd: () => this.end(),
      });
    });
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected end(): void {
    if (this.ended) return;
    this.ended = true;
    this.stop();
    this.landed.emit();
    fadeAway(this.host.nativeElement, () => this.closed.emit());
  }

  /** Tout trouvé, rien trouvé, ou l'un des deux. */
  protected ring(row: TrackResultRow): string {
    if (row.artistCorrect && row.titleCorrect) return '0 0 0 4px var(--color-success)';
    return `0 0 0 4px ${row.artistCorrect || row.titleCorrect ? 'var(--border-neutral)' : 'var(--color-fail)'}`;
  }
}
