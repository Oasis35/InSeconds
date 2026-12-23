import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { onEachFrame } from '../../../ui/motion/motion';

/** En dessous, un écart avec l'heure du serveur (le réseau) se rattrape en douceur ; au-delà, c'est un autre décompte. */
const DRIFT_MS = 500;
/** La part de l'écart rattrapée à chaque valeur reçue. */
const CATCH_UP = 0.1;

/**
 * Le temps du train : un anneau cyan qui se vide autour des secondes qui restent. Les valeurs reçues (cinq par seconde, recalées sur le serveur toutes
 * les deux secondes) ne donnent que l'heure de fin : entre deux, l'anneau suit chaque image. En mouvement réduit, il avance à chaque valeur reçue.
 */
@Component({
  selector: 'app-live-clock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block shrink-0', role: 'timer', '[style.width.px]': 'size()', '[style.height.px]': 'size()' },
  template: `
    <svg class="absolute inset-0 -rotate-90" [attr.viewBox]="'0 0 ' + size() + ' ' + size()" fill="none" aria-hidden="true">
      <circle [attr.cx]="size() / 2" [attr.cy]="size() / 2" [attr.r]="radius()" [attr.stroke-width]="width()" style="stroke:rgb(var(--rgb-text) / 0.13)" />
      <circle #ring [attr.cx]="size() / 2" [attr.cy]="size() / 2" [attr.r]="radius()" [attr.stroke-width]="width()" pathLength="1" stroke-dasharray="1" style="stroke:var(--color-accent-2)" />
    </svg>
    <span class="relative flex h-full items-center justify-center font-semibold tabular-nums text-(--color-accent-2)" style="font-family:var(--font-clock)"
      [style.font-size.px]="fontSize()">{{ shown() }}</span>
  `,
})
export class LiveClockComponent {
  readonly seconds = input.required<number>();
  /** La durée qui remplit l'anneau. */
  readonly total = input.required<number>();
  readonly size = input(52);

  protected readonly width = computed(() => (this.size() > 80 ? 6 : 4));
  protected readonly radius = computed(() => (this.size() - this.width()) / 2);
  protected readonly fontSize = computed(() => Math.round(this.size() * 0.36));
  protected readonly shown = signal(0);
  private readonly ring = viewChild.required<ElementRef<SVGCircleElement>>('ring');
  /** Quand le décompte tombe à zéro, sur l'horloge de la page. */
  private end = -Infinity;

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => {
      const end = performance.now() + this.seconds() * 1000;
      const drift = end - this.end;
      // Écoulé, il ne se rattrape plus : la valeur reçue ne bougera plus, zéro doit s'afficher.
      this.end = this.seconds() <= 0 || Math.abs(drift) > DRIFT_MS ? end : this.end + drift * CATCH_UP;
      this.total();
      untracked(() => this.draw());
    });
    afterNextRender(() => destroyRef.onDestroy(onEachFrame(() => this.draw())));
  }

  private draw(): void {
    const left = Math.max(0, (this.end - performance.now()) / 1000);
    // Le centième retiré : « 5 s » pile ne s'affiche pas « 6 » pour un arrondi de calcul.
    this.shown.set(Math.ceil(Math.max(0, left - 0.01)));
    this.ring().nativeElement.style.strokeDashoffset = String(1 - Math.min(1, left / Math.max(1, this.total())));
  }
}
