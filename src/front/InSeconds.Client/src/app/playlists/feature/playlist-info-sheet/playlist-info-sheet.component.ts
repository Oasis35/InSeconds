import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, Injector, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { ReportSheetComponent, ReportSheetData } from '../report-sheet/report-sheet.component';
import { UnavailableTracksComponent } from '../unavailable-tracks/unavailable-tracks.component';

export interface PlaylistInfoData {
  /** Le code du défi le plus récent de la playlist. */
  readonly code: string;
  /** Le nom de la playlist, en titre du panneau. */
  readonly title: string;
  /** Les titres déjà sortis dans les défis de cette playlist, écrits dans la langue (« 1 200 »). */
  readonly seen: string;
  /** Tous les titres jouables de la playlist sont sortis. */
  readonly all: boolean;
}

/**
 * Le panneau bas du « i » de « Tes playlists » : combien de titres de cette playlist sont déjà sortis dans ses défis et ce que feront les prochains tirages, puis ceux qui ne sortiront
 * pas quand il y a de quoi le dire (`UnavailableTracksComponent`) ; « Signaler un problème » (`ReportSheetComponent`, par-dessus : le fermer ramène ici) et « Fermer ».
 */
@Component({
  selector: 'app-playlist-info-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent, UnavailableTracksComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <app-modal-frame [title]="data.title">
      <p data-testid="info-body">{{ (data.all ? 'playlists.info.allSeen' : 'playlists.info.seen') | translate: { seen: data.seen } }}</p>
      <app-unavailable-tracks [code]="data.code" />
      <div modalActions class="flex flex-col gap-2.5 pt-5">
        <button appButton type="button" variant="neutral" [block]="true" data-testid="info-report" (click)="report()">{{ 'playlists.report.title' | translate }}</button>
        <button appButton type="button" variant="neutral" [block]="true" cdkFocusInitial data-testid="info-close" (click)="ref.close()">{{ 'playlists.warn.close' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class PlaylistInfoSheetComponent {
  protected readonly data = inject<PlaylistInfoData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);

  protected report(): void {
    this.modal.openSheet<void, ReportSheetData, ReportSheetComponent>(ReportSheetComponent, { data: { code: this.data.code }, injector: this.injector });
  }
}
