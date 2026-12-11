import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';

export interface CappedPlaylistData {
  /** Les titres que la playlist annonce, déjà écrits dans la langue (« 1 500 »). */
  readonly announced: string;
  /** Les titres lus au plus (le plafond). */
  readonly limit: string;
}

/** Le panneau bas de la pastille ⚠ de « Tes playlists » : le même texte que l'avertissement de création (« Playlist très longue »), et « Fermer ». */
@Component({
  selector: 'app-capped-playlist-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.warn.capped.title' | translate">
      <p data-testid="capped-body">{{ 'playlists.warn.capped.body' | translate: { announced: data.announced, limit: data.limit } }}</p>
      <div modalActions class="pt-5">
        <button appButton type="button" variant="neutral" [block]="true" cdkFocusInitial data-testid="capped-close" (click)="ref.close()">{{ 'playlists.warn.close' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class CappedPlaylistSheetComponent {
  protected readonly data = inject<CappedPlaylistData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
}
