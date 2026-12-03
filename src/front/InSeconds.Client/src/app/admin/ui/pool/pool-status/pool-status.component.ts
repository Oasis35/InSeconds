import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PoolTrack } from '../../../domain/pool-track';

/** La couleur du texte de chaque statut : rouge (retiré du tirage), muet (a servi), clair (pas encore joué). */
const STATE_COLOR = { disabled: 'var(--color-fail)', used: 'var(--text-muted)', available: 'var(--text-light)' } as const;

/**
 * Le statut d'un morceau du pool, en une pastille : désactivé (rouge : retiré du tirage), utilisé (un mode l'a joué), sinon disponible
 * (pas encore joué, ni désactivé). Le violet est réservé aux autres joueurs : « disponible » prend le contour neutre. Dit **où en est le
 * morceau dans la vie du pool**, pas s'il est tirable : « jouable » et « tirable » sont les effectifs de la tuile en tête de page.
 */
@Component({
  selector: 'app-pool-status',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <span class="text-xs px-2 py-0.5 rounded-full whitespace-nowrap" [style.color]="color()" [style.background]="background()"
      [style.border]="state() === 'available' ? '1px solid var(--border-neutral)' : '1px solid transparent'" data-testid="pool-status" [attr.data-status]="state()">
      {{ 'admin.pool.' + state() | translate }}
    </span>
  `,
})
export class PoolStatusComponent {
  readonly track = input.required<Pick<PoolTrack, 'isDisabled' | 'isUsed'>>();

  protected readonly state = computed<'disabled' | 'used' | 'available'>(() => {
    const track = this.track();
    if (track.isDisabled) return 'disabled';
    return track.isUsed ? 'used' : 'available';
  });
  protected readonly color = computed(() => STATE_COLOR[this.state()]);
  protected readonly background = computed(() => (this.state() === 'available' ? 'transparent' : 'var(--bg-inactive)'));
}
