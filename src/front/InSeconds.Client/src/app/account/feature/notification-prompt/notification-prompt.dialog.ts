import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';

export interface NotificationPromptData {
  /** Appelé dans le toucher même : le navigateur n'accepte de demander l'autorisation qu'à ce moment. */
  readonly accept: () => void;
}

/** « Activer les notifications ? », proposé après la 3e partie. Fermer (« Plus tard », la croix, le fond) ne coupe rien. */
@Component({
  selector: 'app-notification-prompt-dialog',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'account.notifications.prompt.title' | translate">
      <div class="flex flex-col gap-2">
        <button appButton variant="primary" [block]="true" type="button" data-testid="prompt-accept" (click)="accept()">{{ 'account.notifications.prompt.accept' | translate }}</button>
        <button type="button" class="min-h-11 text-sm underline text-(--text-muted) cursor-pointer" data-testid="prompt-later" (click)="later()">{{ 'account.notifications.prompt.later' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class NotificationPromptDialog {
  private readonly data = inject<NotificationPromptData>(DIALOG_DATA);
  private readonly dialog = inject(DialogRef);

  protected accept(): void {
    this.data.accept();
    this.dialog.close();
  }

  protected later(): void {
    this.dialog.close();
  }
}
