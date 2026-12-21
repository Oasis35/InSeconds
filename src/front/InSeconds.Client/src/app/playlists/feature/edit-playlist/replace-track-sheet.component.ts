import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { SearchHit } from '../../domain/challenge';
import { TrackSearchComponent } from '../track-search/track-search.component';

export interface ReplaceTrackData {
  /** Le titre sans extrait, tel qu'il est écrit dans la liste : la recherche part de « artiste titre ». */
  readonly artist: string;
  readonly title: string;
  /** Les morceaux déjà dans la liste. */
  readonly inList: ReadonlySet<number>;
}

/**
 * Le panneau « Remplacer » : un titre sans extrait est remplacé par un autre trouvé chez Deezer, sans quitter la liste qu'on modifie. La recherche part du
 * titre et de l'artiste ; « Choisir » ferme le panneau avec le morceau choisi (la liste, elle, ne change qu'à « Enregistrer »).
 */
@Component({
  selector: 'app-replace-track-sheet',
  imports: [TranslatePipe, ModalFrameComponent, TrackSearchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.edit.replace.title' | translate">
      <p class="mb-3 text-sm" style="color:var(--text-muted)" data-testid="replace-lost">{{ 'playlists.edit.replace.lost' | translate: { artist: data.artist, title: data.title } }}</p>
      <app-track-search [initialQuery]="data.artist + ' ' + data.title" [excluded]="data.inList" actionLabel="playlists.edit.replace.pick" (picked)="ref.close($event)" />
    </app-modal-frame>
  `,
})
export class ReplaceTrackSheetComponent {
  protected readonly data = inject<ReplaceTrackData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<SearchHit>>(DialogRef);
}
