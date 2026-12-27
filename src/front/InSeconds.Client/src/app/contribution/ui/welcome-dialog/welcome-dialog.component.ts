import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';

/** La popup qui dit à un contributeur pourquoi il a l'écran « Contribuer ». Son bouton ferme avec `true` (aller proposer). */
@Component({
  selector: 'app-welcome-dialog',
  imports: [ModalFrameComponent, ButtonComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="title()">
      <p>{{ 'contribution.welcome.intro' | translate }}</p>
      <p class="mt-3 text-(--text-light)">{{ 'contribution.welcome.vote' | translate }}</p>
      <div modalActions class="flex flex-col pt-5">
        <button appButton type="button" [block]="true" data-testid="welcome-propose" (click)="ref.close(true)">{{ 'contribution.welcome.propose' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class WelcomeDialogComponent {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly title = toSignal(inject(TranslateService).stream('contribution.welcome.title'), { initialValue: '' });
}
