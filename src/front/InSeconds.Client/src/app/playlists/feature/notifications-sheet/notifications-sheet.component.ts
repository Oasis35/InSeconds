import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { formatOrdinal } from '../../../ui/format/ordinal';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { GroupAlert, alertKey } from '../../domain/group-alert';

/** Ce que la cloche montre (`bellAlerts`), et ce qui n'était pas lu à l'ouverture. */
export interface NotificationsData {
  readonly alerts: readonly GroupAlert[];
  readonly unreadKeys: readonly string[];
}

/** La clé de la phrase selon le nombre d'amis qui ont joué. */
function playedCountKey(count: number): 'one' | 'two' | 'many' {
  if (count === 1) return 'one';
  return count === 2 ? 'two' : 'many';
}

/** La liste de la cloche : qui défie le joueur, qui a joué chaque défi envoyé, puis les défis reçus déjà joués. Toucher une ligne ferme la feuille en rendant le défi : l'appelant ouvre son jeu ou son détail. */
@Component({
  selector: 'app-notifications-sheet',
  imports: [TranslatePipe, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'playlists.bell.title' | translate">
      <ul class="flex flex-col">
        @for (alert of data.alerts; track alert.code + ':' + alert.groupId) {
          <li>
            <button type="button" class="flex min-h-15 w-full items-center gap-3 py-1.5 text-left touch-manipulation" data-testid="notification-row" (click)="choose(alert)">
              <span class="flex size-[42px] shrink-0 items-center justify-center rounded-full border border-(--color-violet) font-(--font-display) font-extrabold text-(--color-violet)" style="background:rgb(var(--rgb-violet) / 0.14)" aria-hidden="true">{{ alert.isMine ? alert.playedBy.length : initialOf(alert) }}</span>
              <span class="min-w-0 flex-1">
                <span class="block break-words text-[15px] font-bold leading-tight text-(--text-hi)">
                  @if (unread(alert)) {
                    <span class="mr-1.5 inline-block size-2 rounded-full bg-(--color-accent-2) align-middle" aria-hidden="true" data-testid="notification-unread"></span><span class="sr-only">{{ 'playlists.bell.new' | translate }} </span>
                  }
                  {{ whoKey(alert) | translate: who(alert) }}
                </span>
                <span class="block text-xs text-(--text-muted)">
                  {{ (alert.myRank !== null ? 'playlists.bell.metaRank' : 'playlists.bell.meta') | translate: { title: alert.title, group: alert.groupName, rank: rankOf(alert) } }}
                </span>
              </span>
              <span class="shrink-0 text-xl text-(--text-muted)" aria-hidden="true">›</span>
            </button>
          </li>
        }
      </ul>
    </app-modal-frame>
  `,
})
export class NotificationsSheetComponent {
  protected readonly data = inject<NotificationsData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<GroupAlert>>(DialogRef);
  private readonly language = inject(LanguageService);

  protected unread(alert: GroupAlert): boolean {
    return this.data.unreadKeys.includes(alertKey(alert));
  }

  protected whoKey(alert: GroupAlert): string {
    if (!alert.isMine) {
      if (alert.myScore === null) return alert.creatorPseudo ? 'playlists.groupAlert.one' : 'playlists.groupAlert.anon';
      return alert.creatorPseudo ? 'playlists.bell.from' : 'playlists.bell.fromAnon';
    }
    return `playlists.bell.${playedCountKey(alert.playedBy.length)}`;
  }

  protected who(alert: GroupAlert): { pseudo: string | null; first: string; second: string; others: number } {
    return { pseudo: alert.creatorPseudo, first: alert.playedBy[0], second: alert.playedBy[1] ?? '', others: alert.playedBy.length - 1 };
  }

  /** L'initiale d'un défi reçu : celle du créateur, sinon celle du groupe. */
  protected initialOf(alert: GroupAlert): string {
    return (alert.creatorPseudo ?? alert.groupName).trim().charAt(0).toUpperCase();
  }

  protected rankOf(alert: GroupAlert): string {
    return alert.myRank === null ? '' : formatOrdinal(alert.myRank, this.language.current());
  }

  protected choose(alert: GroupAlert): void {
    this.ref.close(alert);
  }
}
