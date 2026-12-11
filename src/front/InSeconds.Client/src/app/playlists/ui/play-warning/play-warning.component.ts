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
  /** Les morceaux perdus qu'on peut encore retrouver à la main (0 : pas de troisième issue). */
  readonly lost: number;
  /** Pour `capped` : les morceaux que la playlist annonce. */
  readonly announced?: number | null;
  /** Pour `capped` : les morceaux lus au plus (le plafond). */
  readonly limit?: number | null;
}

/** Ce que le joueur choisit : jouer quand même, choisir une autre playlist (`false`), ou retrouver les morceaux perdus. */
export type PlayWarningChoice = boolean | 'find';

/**
 * L'avertissement avant de jouer son propre défi quand la playlist offre peu de morceaux (moins de la moitié retrouvée chez Deezer, une petite playlist) ou une playlist plus longue que le plafond de lecture : deux
 * phrases, deux boutons. Se ferme sur `true` (jouer quand même), `false` (choisir une autre playlist) ou `'find'` (retrouver les morceaux perdus, quand il y en a).
 */
@Component({
  selector: 'app-play-warning',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.warn.' + data.kind + '.title' | translate">
      <p data-testid="warning-body">{{ 'playlists.warn.' + data.kind + '.body' | translate: { found: data.playable, read: data.read, count: data.playable, announced: data.announced, limit: data.limit } }}</p>
      <div modalActions class="flex flex-col gap-2.5 pt-5">
        <button appButton type="button" [block]="true" cdkFocusInitial data-testid="warning-play" (click)="ref.close(true)">{{ 'playlists.warn.play' | translate }}</button>
        @if (data.kind === 'low' && data.lost > 0) {
          <button appButton type="button" variant="neutral" [block]="true" data-testid="warning-find" (click)="ref.close('find')">
            {{ (data.lost === 1 ? 'playlists.warn.findOne' : 'playlists.warn.find') | translate: { count: data.lost } }}
          </button>
        }
        <button appButton type="button" variant="neutral" [block]="true" data-testid="warning-other" (click)="ref.close(false)">{{ 'playlists.warn.other' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class PlayWarningComponent {
  protected readonly data = inject<PlayWarningData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<PlayWarningChoice>>(DialogRef);
}
