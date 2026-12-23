import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, inject, input, output, signal } from '@angular/core';

/** La marge gardée à gauche du nom choisi quand la rangée se décale : le nom d'avant dépasse, on voit qu'il y en a un. */
const PEEK = 28;

/**
 * Le trait violet sous le nom du groupe regardé. Les noms gardent leur ordre, c'est lui qui glisse de l'un à l'autre : à poser dans la rangée des noms (`relative`), où
 * chaque nom porte `data-group-name` avec l'id de son groupe. Un nom hors de la rangée y est ramené. `turning` (accueil) : le trait se remplit, `filled` à la fin du tour.
 */
@Component({
  selector: 'app-group-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'pointer-events-none absolute left-0 top-0 block h-0.5 overflow-hidden rounded-sm',
    'aria-hidden': 'true',
    'data-testid': 'group-line',
    '[style.transform]': "'translate(' + place().x + 'px, ' + place().y + 'px)'",
    '[style.width.px]': 'place().width',
    '[class.slide]': 'settled()',
  },
  styles: `
    :host { background: rgb(var(--rgb-text) / 0.22); }
    :host(.slide) { transition: transform 0.35s cubic-bezier(0.3, 0.8, 0.3, 1), width 0.35s cubic-bezier(0.3, 0.8, 0.3, 1); }
    /* Il arrive plein (c'est lui qui a glissé), se vide, puis se remplit : plein, au suivant. */
    .turn-fill { transform-origin: left; animation: turn-fill 6s linear forwards; }
    @keyframes turn-fill { 0%, 6% { transform: scaleX(1); } 10% { transform: scaleX(0); } to { transform: scaleX(1); } }
    :host-context(.no-anim) { transition: none; }
    :host-context(.no-anim) .turn-fill { animation: none; }
    @media (prefers-reduced-motion: reduce) { :host(.slide) { transition: none; } }
  `,
  template: `
    @for (id of [active()]; track id) {
      <span class="block h-full bg-(--color-violet)" [class.turn-fill]="turning()" data-testid="group-line-fill" (animationend)="turn($event)"></span>
    }
  `,
})
export class GroupLineComponent {
  /** L'id du groupe regardé. */
  readonly active = input.required<number | null>();
  readonly turning = input(false);
  readonly filled = output<void>();

  protected readonly place = signal({ x: 0, y: 0, width: 0 });
  /** Posé une première fois : à partir de là seulement, il glisse. */
  protected readonly settled = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => this.follow(this.active()));
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      // Une police qui arrive ou un écran qui tourne change la place des noms.
      const row = this.host.nativeElement.parentElement;
      if (!row || typeof ResizeObserver !== 'function') return;
      const observer = new ResizeObserver(() => this.follow(this.active()));
      for (const name of row.querySelectorAll('[data-group-name]')) observer.observe(name);
      observer.observe(row);
      destroyed.onDestroy(() => observer.disconnect());
    });
  }

  /** Le tour est fini : le dire, et repartir (le groupe peut ne pas changer, si sa lecture échoue). */
  protected turn(event: AnimationEvent): void {
    const fill = event.target as HTMLElement;
    fill.style.animation = 'none';
    // Lire la géométrie oblige le navigateur à prendre en compte l'arrêt avant la relance.
    fill.getBoundingClientRect();
    fill.style.animation = '';
    this.filled.emit();
  }

  private follow(id: number | null): void {
    const row = this.host.nativeElement.parentElement;
    const name = row?.querySelector<HTMLElement>(`[data-group-name="${id}"]`);
    if (!row || !name) return;
    const frame = row.getBoundingClientRect();
    const box = name.getBoundingClientRect();
    const x = Math.round(box.left - frame.left + row.scrollLeft);
    this.place.set({ x, y: Math.round(box.bottom - frame.top) - 2, width: Math.round(box.width) });
    if (x < row.scrollLeft || x + box.width > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: x - Math.min(PEEK, Math.max(0, row.clientWidth - box.width)), behavior: this.settled() ? 'smooth' : 'instant' });
    }
    if (box.width > 0) requestAnimationFrame(() => this.settled.set(true));
  }
}
