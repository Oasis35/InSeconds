import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Le premier dépôt d'une playlist : on lit tout, et on cherche une version jouable pour chaque titre sans extrait. Un chiffre (« 120 / 314 »), une fine barre, une phrase
 * qui dit pourquoi on attend. Montré seulement tant que la recherche court.
 */
@Component({
  selector: 'app-prepare-progress',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2 text-left', role: 'status', 'data-testid': 'prepare-progress' },
  template: `
    <span class="text-[15px] tabular-nums" style="color:var(--text-hi)" data-testid="prepare-count">{{ 'playlists.create.preparing' | translate: { done: done(), total: total() } }}</span>
    <div class="w-full overflow-hidden rounded-full" style="height:6px;background:var(--bg-surface-2);border:1px solid var(--border-medium)" aria-hidden="true">
      <div class="h-full" style="background:var(--color-accent-3)" [style.width.%]="percent()"></div>
    </div>
    <span class="text-sm" style="color:var(--text-muted)">{{ 'playlists.create.preparingWhy' | translate }}</span>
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
