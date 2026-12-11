import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';

export interface CappedPlaylistData {
  /** Les titres que la playlist annonce. */
  readonly announced: number;
  /** Les titres lus au plus (le plafond). */
  readonly limit: number;
}

/** Le panneau bas de la pastille ⚠ de « Tes playlists » : le même texte que l'avertissement de création (« Playlist très longue »), et « Fermer ». */
@Component({
  selector: 'app-capped-playlist-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.warn.capped.title' | translate">
      <p data-testid="capped-body">{{ 'playlists.warn.capped.body' | translate: { announced: format(data.announced), limit: format(data.limit) } }}</p>
      <div modalActions class="pt-5">
        <button appButton type="button" variant="neutral" [block]="true" cdkFocusInitial data-testid="capped-close" (click)="ref.close()">{{ 'playlists.warn.close' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class CappedPlaylistSheetComponent {
  protected readonly data = inject<CappedPlaylistData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly language = inject(LanguageService);

  protected format(value: number): string {
    return new Intl.NumberFormat(this.language.current() === 'en' ? 'en-GB' : 'fr-FR').format(value);
  }
}
