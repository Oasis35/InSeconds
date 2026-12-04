import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalFrameComponent } from '../../../../ui/modal/modal-frame.component';
import { DeezerResult } from '../../../domain/pool-track';

/** Ce que l'admin fait d'un résultat de la recherche Deezer : l'ajouter au pool, ou l'envoyer au vote des contributeurs. */
export type ResultAction = 'pool' | 'vote';

/**
 * Le panneau bas d'un résultat de la recherche Deezer (« Morceaux ») : le nom du morceau, puis deux choix de la taille d'un doigt, chacun avec
 * sa phrase (« Jouable tout de suite », « Dans le sas, ouvert aux contributeurs »). Il se ferme sur le choix, ou sans rien (Échap, fond, croix).
 * Il n'appelle rien : la page agit. Deux lignes de liste tactiles (56 px) plutôt que deux boutons `appButton` : chacune porte une phrase, et aucun choix n'est l'action principale.
 */
@Component({
  selector: 'app-result-actions-sheet',
  imports: [TranslatePipe, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="track.artist + ' - ' + track.title">
      <ul class="flex flex-col m-0 p-0 list-none">
        @for (choice of choices; track choice.action) {
          <li style="border-top:1px solid var(--border-subtle)">
            <button type="button" class="w-full min-h-14 py-2 text-left flex flex-col justify-center" (click)="pick(choice.action)" [attr.data-testid]="'result-action-' + choice.action">
              <span class="text-base" style="color:var(--text-hi)">{{ choice.label | translate }}</span>
              <span class="text-sm" style="color:var(--text-muted)">{{ choice.hint | translate }}</span>
            </button>
          </li>
        }
      </ul>
    </app-modal-frame>
  `,
})
export class ResultActionsSheet {
  protected readonly track = inject<DeezerResult>(DIALOG_DATA);
  private readonly dialog = inject<DialogRef<ResultAction>>(DialogRef);

  protected readonly choices: readonly { action: ResultAction; label: string; hint: string }[] = [
    { action: 'pool', label: 'admin.addPanel.sheet.pool', hint: 'admin.addPanel.sheet.poolHint' },
    { action: 'vote', label: 'admin.addPanel.sheet.vote', hint: 'admin.addPanel.sheet.voteHint' },
  ];

  protected pick(action: ResultAction): void {
    this.dialog.close(action);
  }
}
