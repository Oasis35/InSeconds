import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { GuestAccountTileComponent } from '../../../account/ui/guest-account-tile/guest-account-tile.component';
import { GuestTileKind } from '../../domain/toasts';
import { pluralKey } from '../../domain/streak';
import { StreakIconComponent, StreakIconName } from '../streak-icon/streak-icon.component';

/**
 * La tuile « crée un compte » d'un invité, sous la carte du défi : ce que le compte lui garde (parties, série, gel, amis). La tuile est celle du
 * domaine `account` ; le défi du jour lui donne son texte et son icône. Une croix la ferme (elle revient sur un événement ou après quelques jours,
 * `domain/toasts`), sauf la série perdue, dite une fois.
 */
@Component({
  selector: 'app-daily-guest-tile',
  imports: [TranslatePipe, GuestAccountTileComponent, StreakIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <app-guest-account-tile [kind]="kind()" [title]="titleKey() | translate: { streak: streak() }" [body]="'daily.guestTile.' + kind() + '.body' | translate"
      [dismissible]="kind() !== 'lost'" (dismissed)="dismissed.emit()">
      <span tileIcon [style.color]="iconColor()"><app-streak-icon [name]="icon()" /></span>
    </app-guest-account-tile>
  `,
})
export class DailyGuestTileComponent {
  readonly kind = input.required<GuestTileKind>();
  /** La série à dire (série perdue, ou série en cours). */
  readonly streak = input(0);
  readonly dismissed = output<void>();

  protected readonly titleKey = computed(() =>
    this.kind() === 'lost' ? `daily.guestTile.lost.title.${pluralKey(this.streak())}` : `daily.guestTile.${this.kind()}.title`);
  protected readonly icon = computed<StreakIconName>(() => {
    switch (this.kind()) {
      case 'lost': return 'heart-crack';
      case 'freezeMiss': return 'snowflake';
      default: return 'flame';
    }
  });
  protected readonly iconColor = computed(() => (this.kind() === 'freezeMiss' ? 'var(--color-accent-2)' : 'var(--color-accent-3)'));
}
