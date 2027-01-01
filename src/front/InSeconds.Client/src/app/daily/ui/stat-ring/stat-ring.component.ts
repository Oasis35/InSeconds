import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, input, viewChild } from '@angular/core';
import { fillRing } from '../../../ui/motion/motion';

/**
 * Un chiffre du joueur dans un rond, avec son libellé dessous. Un anneau mesure (`ratio` de 0 à 1 : la part jouée, le score sur le maximum),
 * un disque teinté compte (`ratio` absent : un nombre sans maximum, comme la série). L'ambre est le joueur ; le texte est déjà traduit.
 */
@Component({
  selector: 'app-stat-ring',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-center gap-3 min-w-0 text-center' },
  template: `
    <span #ring class="stat-shape" [class.stat-shape--count]="ratio() === null" [style.--size]="size() + 'px'" [style.--ratio]="percent()" data-testid="stat-ring">
      <span class="stat-value" [style.color]="highlight() ? 'var(--color-accent-3)' : 'var(--text-hi)'" data-testid="stat-value">{{ value() }}</span>
    </span>
    <span class="text-[13px] leading-snug text-(--text-muted)">
      <span class="block">{{ label() }}</span>
      @if (sub()) {
        <span class="block text-(--text-faint)" data-testid="stat-sub">{{ sub() }}</span>
      }
    </span>
  `,
  styles: `
    /* Pas de classe « ring » : c'est un utilitaire Tailwind (contour). Le rond rétrécit avec sa colonne (petits écrans), et le chiffre avec le rond. */
    .stat-shape {
      position: relative; isolation: isolate; container-type: inline-size; width: min(var(--size), 100%); aspect-ratio: 1; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
    }
    .stat-shape::before {
      content: ''; position: absolute; inset: 0; z-index: -1; border-radius: 50%;
      background: conic-gradient(var(--color-accent-3) var(--ratio), rgb(var(--rgb-text) / 0.11) 0);
      mask: radial-gradient(farthest-side, transparent calc(100% - 5px), black calc(100% - 4.5px));
    }
    .stat-shape--count { background: rgb(var(--rgb-accent-3) / 0.17); }
    .stat-shape--count::before { display: none; }
    .stat-value { font-family: var(--font-score); font-size: 24cqi; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }
  `,
})
export class StatRingComponent {
  readonly value = input.required<string | number>();
  readonly label = input.required<string>();
  /** La mention sous le libellé : « sur 5 000 », « 26 % ». */
  readonly sub = input<string | null>(null);
  /** La part remplie de l'anneau (0 à 1) ; `null` : un compteur, en disque. */
  readonly ratio = input<number | null>(null);
  readonly highlight = input(false);
  readonly size = input(92);

  private readonly ring = viewChild.required<ElementRef<HTMLElement>>('ring');

  constructor() {
    // L'anneau se remplit en arrivant à l'écran, et de nouveau quand sa mesure change (un autre mois).
    afterRenderEffect(onCleanup => onCleanup(fillRing(this.ring().nativeElement, this.percent())));
  }

  protected readonly percent = computed(() => `${Math.min(1, Math.max(0, this.ratio() ?? 0)) * 100}%`);
}
