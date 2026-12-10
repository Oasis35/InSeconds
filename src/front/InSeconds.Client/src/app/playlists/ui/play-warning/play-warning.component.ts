import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { PlayWarning } from '../../domain/challenge';

export interface PlayWarningData {
  readonly kind: PlayWarning;
  /** Les morceaux jouables. */
  readonly playable: number;
  /** Les morceaux lus chez Spotify (`null` : playlist Deezer). */
  readonly read: number | null;
}

/**
 * L'avertissement avant de jouer son propre défi quand la playlist offre peu de morceaux (moins de la moitié retrouvée chez Deezer, ou une petite playlist) : deux
 * phrases, deux boutons. Se ferme sur `true` (jouer quand même) ou `false` (choisir une autre playlist).
 */
@Component({
  selector: 'app-play-warning',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.warn.' + data.kind + '.title' | translate">
      <p data-testid="warning-body">{{ 'playlists.warn.' + data.kind + '.body' | translate: { found: data.playable, read: data.read, count: data.playable } }}</p>
      <div modalActions class="flex flex-col gap-2.5 pt-5">
        <button appButton type="button" [block]="true" cdkFocusInitial data-testid="warning-play" (click)="ref.close(true)">{{ 'playlists.warn.play' | translate }}</button>
        <button appButton type="button" variant="neutral" [block]="true" data-testid="warning-other" (click)="ref.close(false)">{{ 'playlists.warn.other' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class PlayWarningComponent {
  protected readonly data = inject<PlayWarningData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
}
