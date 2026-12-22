import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';

export interface PlaylistInfoData {
  /** Le nom de la playlist, en titre du panneau. */
  readonly title: string;
  /** Les titres déjà sortis dans les défis de cette playlist, écrits dans la langue (« 1 200 »). */
  readonly seen: string;
  /** Tous les titres jouables de la playlist sont sortis. */
  readonly all: boolean;
}

/** Le panneau bas du « i » de « Tes playlists » : combien de titres de cette playlist sont déjà sortis dans ses défis et ce que feront les prochains tirages ; « Fermer ». */
@Component({
  selector: 'app-playlist-info-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <app-modal-frame [title]="data.title">
      <p data-testid="info-body">{{ (data.all ? 'playlists.info.allSeen' : 'playlists.info.seen') | translate: { seen: data.seen } }}</p>
      <div modalActions class="pt-5">
        <button appButton type="button" variant="neutral" [block]="true" cdkFocusInitial data-testid="info-close" (click)="ref.close()">{{ 'playlists.warn.close' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class PlaylistInfoSheetComponent {
  protected readonly data = inject<PlaylistInfoData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
}
