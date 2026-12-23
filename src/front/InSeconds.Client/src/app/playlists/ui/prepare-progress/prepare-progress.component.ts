import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Une playlist qui n'a pas assez de titres jouables : on cherche une version jouable pour chaque titre sans extrait. Le bouton « Jouer » devient la barre : « 114 / 314 » sur
 * un fond qui se remplit d'ambre, à la place du bouton, sans autre texte. Montré seulement tant que la recherche court.
 */
@Component({
  selector: 'app-prepare-progress',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative flex h-14 w-full items-center justify-center overflow-hidden rounded-(--radius-button) text-[15px] font-bold tabular-nums',
    style: 'background:var(--bg-surface-2);border:1px solid var(--color-accent-3);color:var(--text-hi)',
    role: 'status',
    'data-testid': 'prepare-progress',
  },
  template: `
    <span class="absolute inset-y-0 left-0" style="background:rgb(var(--rgb-accent-3) / 0.35)" aria-hidden="true" [style.width.%]="percent()"></span>
    <span class="sr-only">{{ 'playlists.create.preparingLabel' | translate }}</span>
    <span class="relative" data-testid="prepare-count">{{ 'playlists.create.preparing' | translate: { done: done(), total: total() } }}</span>
  `,
})
export class PrepareProgressComponent {
  /** Combien de titres sans extrait restent à chercher. */
  readonly left = input.required<number>();
  /** Combien il y en avait au début. */
  readonly total = input.required<number>();

  protected readonly done = computed(() => Math.max(0, this.total() - this.left()));
  protected readonly percent = computed(() => (this.total() <= 0 ? 0 : Math.round((this.done() / this.total()) * 100)));
}
