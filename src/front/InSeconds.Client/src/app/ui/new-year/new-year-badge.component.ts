import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { NewYearPhase } from './new-year';
import { SparkleBurstComponent } from '../sparkle-burst/sparkle-burst.component';

const SWAP_MS = 4200;

/**
 * La pastille d'année à côté du logo : « 2026 » la veille, « 2027 » ensuite. Quand la page l'anime (l'accueil), elle alterne l'année et
 * « Bonne année » à largeur fixe (les deux textes sont empilés dans la même case, la pastille garde la taille du plus long), avec de petites gerbes près d'elle.
 * Sinon elle reste fixe. Aucune alternance quand le téléphone demande moins de mouvement.
 */
@Component({
  selector: 'app-new-year-badge',
  imports: [TranslatePipe, SparkleBurstComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'new-year-badge', 'aria-hidden': 'true', class: 'relative inline-flex shrink-0' },
  template: `
    <span class="pill">
      <b class="label year" [class.on]="!greeting()" data-testid="new-year-year">{{ year() }}</b>
      @if (alternates()) {
        <b class="label greeting" [class.on]="greeting()" data-testid="new-year-greeting">{{ 'ui.newYear.greeting' | translate }}</b>
      }
    </span>
    @if (bursts()) {
      <app-sparkle-burst [startAfterMs]="1800" />
    }
  `,
  styles: `
    .pill {
      display: inline-grid; place-items: center; height: 1.25rem; padding: 0 0.5rem; border-radius: 0.375rem;
      border: 1px solid var(--core-orange); color: var(--core-orange); box-shadow: var(--tube-amber);
      font-family: var(--font-display); font-weight: 800; font-size: 0.625rem; line-height: 1; letter-spacing: 0.1em; text-transform: uppercase;
      white-space: nowrap; perspective: 60px;
    }
    @media (min-width: 360px) { .pill { font-size: 0.6875rem; } }
    .label { grid-area: 1 / 1; opacity: 0; transform: rotateX(90deg); transition: opacity 1.2s cubic-bezier(0.45, 0, 0.25, 1), transform 1.2s cubic-bezier(0.45, 0, 0.25, 1); }
    .label.on { opacity: 1; transform: none; }
    /* Sous 360 px de large, le vœu (« Happy New Year » en anglais) ferait déborder l'en-tête : l'année reste seule, fixe. */
    @media (max-width: 359px) {
      .greeting { display: none; }
      .year { opacity: 1; transform: none; }
    }
    :host-context(.no-anim) .label { transition: none; }
    @media (prefers-reduced-motion: reduce) { .label { transition: none; } }
  `,
})
export class NewYearBadgeComponent implements OnInit {
  readonly phase = input.required<NewYearPhase>();
  readonly year = input.required<number>();
  /** L'accueil anime la pastille ; les autres écrans la gardent fixe. */
  readonly lively = input(false);
  /** Les gerbes de la journée (à chaque affichage de l'accueil les 1er et 2 janvier, décidé par la page). */
  readonly bursts = input(false);

  protected readonly greeting = signal(false);
  protected readonly alternates = computed(() => this.phase() === 'year' && this.lively() && !prefersReducedMotion());
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    if (!this.alternates()) return;
    const timer = setInterval(() => this.greeting.update((value) => !value), SWAP_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
