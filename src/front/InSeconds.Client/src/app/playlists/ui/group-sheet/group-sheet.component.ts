import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { CreatorGroup } from '../../domain/play';

/** « Défier quel groupe ? » : les groupes du créateur ; un groupe qui a déjà un défi en cours n'est pas proposable. Se ferme sur l'identifiant choisi. */
@Component({
  selector: 'app-group-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.end.groupPickTitle' | translate">
      <ul class="flex flex-col gap-2.5">
        @for (group of data; track group.groupId) {
          <li>
            <button appButton type="button" variant="secondary" [block]="true" [disabled]="group.busy || group.proposed" [attr.cdkFocusInitial]="$first ? '' : null" data-testid="group-sheet-option" (click)="ref.close(group.groupId)">
              {{ group.name }}@if (group.proposed) { · {{ 'playlists.end.groupSentShort' | translate }} } @else if (group.busy) { · {{ 'playlists.end.groupBusyShort' | translate }} }
            </button>
          </li>
        }
      </ul>
    </app-modal-frame>
  `,
})
export class GroupSheetComponent {
  protected readonly data = inject<readonly CreatorGroup[]>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<number>>(DialogRef);
}
