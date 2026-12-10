import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';

/** Le bouton « Morceau suivant » de la révélation, qui devient « Voir le résultat » au dernier morceau (partagé par les modes). */
@Component({
  selector: 'app-round-next',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <button appButton type="button" [block]="true" (click)="next.emit()">
      {{ (last() ? 'gameplay.round.seeResult' : 'gameplay.round.nextTrack') | translate }}
    </button>
  `,
})
export class RoundNextComponent {
  readonly last = input.required<boolean>();
  readonly next = output<void>();
}
