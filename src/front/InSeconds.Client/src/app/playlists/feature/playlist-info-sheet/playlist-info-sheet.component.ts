import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Router } from '@angular/router';
import { ChangeDetectionStrategy, Component, Injector, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { PlaylistKind } from '../../domain/my-playlists';
import { DeletePlaylistData, DeletePlaylistSheetComponent } from '../delete-playlist-sheet/delete-playlist-sheet.component';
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
  /** D'où vient la playlist : composée à la main, sa liste se modifie. */
  readonly kind: PlaylistKind;
}

/** Ce que la fiche rend en se fermant : `deleted` quand la playlist vient d'être supprimée (la liste la retire). */
export type PlaylistInfoResult = 'deleted' | undefined;

/**
 * La fiche d'une playlist de « Tes playlists », en panneau bas (la ligne entière et « ⋮ » l'ouvrent) : combien de titres sont déjà sortis dans ses défis et ce que feront les
 * prochains tirages, puis ceux qui ne sortiront pas quand il y a de quoi le dire (`UnavailableTracksComponent`), et le menu : « Modifier la liste » (playlist faite à la main),
 * « Signaler un problème » (`ReportSheetComponent`, par-dessus : le fermer ramène ici), « Supprimer cette playlist » (`DeletePlaylistSheetComponent`, en rouge : la fiche se ferme
 * sur `deleted` une fois supprimée) et « Fermer ».
 */
@Component({
  selector: 'app-playlist-info-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent, UnavailableTracksComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <app-modal-frame [title]="data.title">
      <p data-testid="info-body">{{ (data.all ? 'playlists.info.allSeen' : 'playlists.info.seen') | translate: { seen: data.seen } }}</p>
      <app-unavailable-tracks [code]="data.code" [kind]="data.kind" />
      <ul class="mt-3 flex flex-col border-t border-(--border-subtle)">
        @if (data.kind === 'hand') {
          <li class="border-b border-(--border-subtle)">
            <button type="button" class="flex min-h-12 w-full items-center justify-between gap-3 text-left text-(--text-hi)" data-testid="info-edit" (click)="edit()">
              {{ 'playlists.sheet.edit' | translate }}<span aria-hidden="true" class="text-(--text-muted)">›</span>
            </button>
          </li>
        }
        <li class="border-b border-(--border-subtle)">
          <button type="button" class="flex min-h-12 w-full items-center justify-between gap-3 text-left text-(--text-hi)" data-testid="info-report" (click)="report()">
            {{ 'playlists.report.title' | translate }}<span aria-hidden="true" class="text-(--text-muted)">›</span>
          </button>
        </li>
        <li class="border-b border-(--border-subtle)">
          <button type="button" class="flex min-h-12 w-full items-center justify-between gap-3 text-left text-(--text-error)" data-testid="info-delete" (click)="remove()">
            {{ 'playlists.sheet.delete' | translate }}<span aria-hidden="true">›</span>
          </button>
        </li>
      </ul>
      <div modalActions class="flex flex-col gap-2.5 pt-5">
        <button appButton type="button" variant="neutral" [block]="true" cdkFocusInitial data-testid="info-close" (click)="ref.close()">{{ 'playlists.warn.close' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class PlaylistInfoSheetComponent {
  protected readonly data = inject<PlaylistInfoData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PlaylistInfoResult>>(DialogRef);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);

  protected edit(): void {
    this.ref.close();
    void this.router.navigate(['/playlists', this.data.code, 'edit']);
  }

  protected report(): void {
    this.modal.openSheet<void, ReportSheetData, ReportSheetComponent>(ReportSheetComponent, { data: { code: this.data.code }, injector: this.injector });
  }

  /** La confirmation s'ouvre par-dessus : « Annuler » ramène ici, une suppression ferme aussi la fiche. */
  protected async remove(): Promise<void> {
    const ref = this.modal.openSheet<boolean, DeletePlaylistData, DeletePlaylistSheetComponent>(DeletePlaylistSheetComponent, { data: { code: this.data.code, title: this.data.title }, injector: this.injector });
    if ((await firstValueFrom(ref.closed)) === true) this.ref.close('deleted');
  }
}
