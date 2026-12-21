import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';

export interface SilentTracksData {
  /** Les titres sans extrait, déjà écrits dans la langue (« 1 200 »). */
  readonly silent: string;
}

/** Le panneau bas de la pastille ambre de « Tes playlists » : ces titres n'ont pas d'extrait de 30 s chez Deezer, ils ne sont jamais tirés ; « Fermer ». Pas de fenêtre ni de roue. */
@Component({
  selector: 'app-silent-tracks-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.warn.silent.title' | translate">
      <p data-testid="silent-body">{{ 'playlists.warn.silent.body' | translate: { silent: data.silent } }}</p>
      <div modalActions class="pt-5">
        <button appButton type="button" variant="neutral" [block]="true" cdkFocusInitial data-testid="silent-close" (click)="ref.close()">{{ 'playlists.warn.close' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class SilentTracksSheetComponent {
  protected readonly data = inject<SilentTracksData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
}
