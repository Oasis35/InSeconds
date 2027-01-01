import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * La forme de ce qui se charge, à la place d'un « Chargement… » : une liste (classement, morceaux), un calendrier ou un profil. Elle n'apparaît
 * qu'après un court instant, pour ne pas clignoter quand la réponse est déjà là ; les lecteurs d'écran lisent `label`. Fixe en mouvement réduit.
 */
@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', 'data-testid': 'skeleton', '[attr.data-shape]': 'shape()' },
  template: `
    <p class="sr-only" role="status">{{ label() }}</p>
    <div class="wait flex flex-col" aria-hidden="true">
      @switch (shape()) {
        @case ('list') {
          @for (width of lines(); track $index) {
            <div class="flex items-center gap-3 min-h-16" data-testid="skeleton-line">
              <i class="h-4 w-4 shrink-0 rounded-full"></i>
              <span class="flex flex-1 flex-col gap-2.5"><i class="h-3.5 rounded-full" [style.width.%]="width"></i><i class="h-2.5 w-full rounded-full"></i></span>
            </div>
          }
        }
        @case ('calendar') {
          <div class="flex items-center gap-3.5 pb-6"><i class="size-13 rounded-(--radius-button)"></i><i class="h-4 w-32 rounded-full"></i></div>
          <div class="grid grid-cols-7 gap-1">
            @for (day of days; track day) { <i class="mx-auto aspect-square w-full max-w-11 rounded-full"></i> }
          </div>
        }
        @case ('profile') {
          <i class="h-16 w-44 rounded-(--radius-button)"></i>
          <i class="mt-4 h-24 w-full rounded-(--radius-button)"></i>
          <div class="grid grid-cols-2 gap-x-6 gap-y-8 pt-10">
            @for (ring of rings; track ring) { <i class="mx-auto size-27 rounded-full"></i> }
          </div>
        }
      }
    </div>
  `,
  styles: `
    i { display: block; background: rgb(var(--rgb-text) / 0.08); }
    .wait { animation: arrive 0.2s 0.2s both, breathe 1.6s 0.4s ease-in-out infinite; }
    @keyframes arrive { from { opacity: 0; } }
    @keyframes breathe { 50% { opacity: 0.45; } }
    @media (prefers-reduced-motion: reduce) { .wait { animation: arrive 0.01s 0.2s both; } }
  `,
})
export class SkeletonComponent {
  readonly shape = input.required<'list' | 'calendar' | 'profile'>();
  /** Ce que dit un lecteur d'écran, déjà traduit (« Chargement… »). */
  readonly label = input.required<string>();
  /** Le nombre de lignes d'une liste, quand on le connaît (les membres d'un groupe) ; huit au plus. */
  readonly rows = input(4);

  protected readonly lines = computed(() => Array.from({ length: Math.min(8, Math.max(1, this.rows())) }, (_, at) => [46, 38, 52, 32][at % 4]));
  protected readonly days = Array.from({ length: 35 }, (_, at) => at);
  protected readonly rings = [1, 2, 3, 4];
}
