import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';

export interface SentSilentData {
  /** Les titres du dernier défi envoyé qui n'ont plus d'extrait. */
  readonly count: number;
  /** Une playlist faite à la main : sa liste se modifie (un second geste est proposé). */
  readonly hand: boolean;
}

/** Ce que le créateur choisit : un nouveau tirage, modifier la liste (playlist à la main), ou rien (le panneau se ferme). */
export type SentSilentChoice = 'redraw' | 'edit';

/**
 * Le panneau bas de la pastille « titres sautés chez tes amis » : ces titres n'ont plus d'extrait chez Deezer, tes amis les passent et jouent les autres. Un seul bouton
 * plein, « Tirer 5 autres » (le geste qui règle le plus souvent) ; pour une playlist à la main, « Modifier la playlist » en second. Échap ferme sans rien faire.
 */
@Component({
  selector: 'app-sent-silent-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.warn.sentSilent.title' | translate">
      <p data-testid="sent-silent-body">{{ (data.count === 1 ? 'playlists.warn.sentSilent.bodyOne' : 'playlists.warn.sentSilent.bodyOther') | translate: { count: data.count } }}</p>
      <div modalActions class="flex flex-col gap-3 pt-5">
        <button appButton type="button" [block]="true" cdkFocusInitial data-testid="sent-silent-redraw" (click)="ref.close('redraw')">{{ 'playlists.warn.sentSilent.redraw' | translate }}</button>
        @if (data.hand) {
          <button appButton type="button" variant="neutral" [block]="true" data-testid="sent-silent-edit" (click)="ref.close('edit')">{{ 'playlists.warn.sentSilent.edit' | translate }}</button>
        }
      </div>
    </app-modal-frame>
  `,
})
export class SentSilentSheetComponent {
  protected readonly data = inject<SentSilentData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<SentSilentChoice>>(DialogRef);
}
