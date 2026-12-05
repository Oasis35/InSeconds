import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ForcedTracks } from '../../../domain/forced-tracks';
import { PoolTrack, trackLabel } from '../../../domain/pool-track';

/**
 * Les morceaux imposés au défi de demain, en tête de l'onglet Morceaux : « Demain : 2 / 5 imposés » et, pour chacun, une pastille qu'on retire
 * d'un toucher. Les autres places sont tirées comme d'habitude. Muet tant qu'aucun morceau n'est imposé (on les impose depuis la barre de la
 * sélection) ; si la génération a remplacé un imposé devenu inéligible, une ligne le dit. Le composant n'appelle rien : il émet `remove` ou `clear`.
 */
@Component({
  selector: 'app-pool-forced-tracks',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (forced(); as state) {
      @if (state.replacedToday > 0) {
        <p class="text-xs rounded-(--radius-card) px-4 py-2.5" role="status" style="background:var(--bg-surface);color:var(--color-warn)" data-testid="forced-replaced">
          {{ 'admin.pool.forced.replacedToday' | translate: { count: state.replacedToday } }}
        </p>
      }
      @if (!state.generated && state.trackIds.length > 0) {
        <section class="rounded-(--radius-card) px-4 py-3 flex flex-col gap-2" style="background:var(--bg-surface)" [attr.aria-label]="'admin.pool.forced.label' | translate" data-testid="forced-tracks">
          <div class="flex items-center justify-between gap-3">
            <h2 class="text-sm font-semibold" style="color:var(--text-hi)" data-testid="forced-count">
              {{ 'admin.pool.forced.title' | translate: { count: state.trackIds.length, required: state.required } }}
            </h2>
            <button type="button" appButton variant="ghost" size="sm" class="min-h-11" [disabled]="saving()" (click)="clear.emit()" data-testid="forced-clear">
              {{ 'admin.pool.forced.clear' | translate }}
            </button>
          </div>
          <ul class="flex flex-wrap gap-2">
            @for (item of items(); track item.id) {
              <li class="flex items-center gap-1 rounded-(--radius-button) pl-3 text-sm min-w-0 max-w-full" style="background:var(--bg-inactive);color:var(--text-hi)" data-testid="forced-item">
                <span class="truncate">{{ item.label }}</span>
                <button type="button" class="w-11 h-11 shrink-0 flex items-center justify-center" style="color:var(--text-muted)" [disabled]="saving()"
                  [attr.aria-label]="'admin.pool.forced.remove' | translate: { track: item.label }" (click)="remove.emit(item.id)" data-testid="forced-remove">
                  <span aria-hidden="true">✕</span>
                </button>
              </li>
            }
          </ul>
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.pool.forced.rest' | translate: { count: state.required - state.trackIds.length } }}</p>
        </section>
      }
    }
  `,
})
export class PoolForcedTracksComponent {
  readonly forced = input.required<ForcedTracks | null>();
  /** Le pool, pour nommer les morceaux imposés. */
  readonly tracks = input.required<readonly PoolTrack[]>();
  readonly saving = input(false);

  readonly remove = output<number>();
  readonly clear = output();

  protected readonly items = computed(() => {
    const byId = new Map(this.tracks().map(t => [t.id, t] as const));
    return (this.forced()?.trackIds ?? []).map(id => {
      const track = byId.get(id);
      return { id, label: track ? trackLabel(track) : `#${id}` };
    });
  });
}
