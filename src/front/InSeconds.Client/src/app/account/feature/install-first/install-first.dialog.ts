import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { InstallStepsComponent } from '../../../ui/install-steps/install-steps.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';

/** iPhone, appli pas encore sur l'écran d'accueil : les étapes d'installation avant de pouvoir activer les notifications. */
@Component({
  selector: 'app-install-first-dialog',
  imports: [TranslatePipe, ButtonComponent, InstallStepsComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'account.notifications.installFirst.title' | translate">
      <div class="flex flex-col gap-3">
        <app-install-steps />
        <p class="text-sm text-(--text-light)">{{ 'account.notifications.installFirst.then' | translate }}</p>
        <button appButton variant="neutral" [block]="true" type="button" (click)="close()">{{ 'account.notifications.installFirst.close' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class InstallFirstDialog {
  private readonly dialog = inject(DialogRef);

  protected close(): void {
    this.dialog.close();
  }
}
