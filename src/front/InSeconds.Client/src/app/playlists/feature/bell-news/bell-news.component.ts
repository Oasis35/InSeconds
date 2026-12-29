import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, EnvironmentInjector, Injector, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { formatOrdinal } from '../../../ui/format/ordinal';
import { ModalService } from '../../../ui/modal/modal.service';
import { GroupNews } from '../../data-access/group-news';
import { providePlaylistsApi } from '../../data-access/playlists.providers';
import { GroupAlert, isToPlay, isUnread } from '../../domain/group-alert';
import { GroupChallengeSheetComponent, GroupChallengeSheetData } from '../group-challenge-sheet/group-challenge-sheet.component';

/** La clé de la phrase selon le nombre d'amis qui ont joué. */
function playedCountKey(count: number): 'one' | 'two' | 'many' {
  if (count === 1) return 'one';
  return count === 2 ? 'two' : 'many';
}

/**
 * Les nouvelles de la bulle de la cloche : qui défie le joueur (▶), qui a joué chaque défi envoyé, les défis reçus déjà joués. Les pas lues d'abord, en gras ; les
 * lues restent, plus légères. La liste défile seule. Toucher une ligne la marque lue, ferme la bulle, puis ouvre le jeu ou le détail du défi.
 */
@Component({
  selector: 'app-bell-news',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-0 flex-col' },
  template: `
    @if (unreadCount(); as count) {
      <div class="flex min-h-11 shrink-0 items-center justify-between gap-3 px-4 pt-0.5">
        <span class="text-sm font-bold text-(--color-violet)" data-testid="bell-unread">{{ (count === 1 ? 'playlists.bell.unreadOne' : 'playlists.bell.unreadMany') | translate: { count } }}</span>
        <button type="button" class="min-h-11 text-right text-sm text-(--text-light) underline underline-offset-3 cursor-pointer touch-manipulation" data-testid="bell-read-all" (click)="news.markAllRead()">{{ 'playlists.bell.readAll' | translate }}</button>
      </div>
    }
    @if (items().length > 0) {
      <!-- Hauteur de quatre lignes et demie : la dernière, coupée, dit que la liste continue. -->
      <ul class="flex max-h-[17.5rem] min-h-0 flex-col overflow-y-auto overscroll-contain px-4 pb-1 touch-pan-y" [class.pt-1]="!unreadCount()" data-testid="bell-list" tabindex="-1">
        @for (alert of items(); track alert.code + ':' + alert.groupId) {
          @let fresh = unread(alert);
          <li>
            <button type="button" class="flex min-h-15 w-full items-center gap-3 py-2 text-left cursor-pointer touch-manipulation" data-testid="notification-row" (click)="choose(alert)">
              <span class="flex size-[42px] shrink-0 items-center justify-center rounded-full border border-(--color-violet) font-(--font-display) font-extrabold text-(--color-violet)" style="background:rgb(var(--rgb-violet) / 0.14)" aria-hidden="true">{{ alert.isMine ? alert.playedBy.length : initialOf(alert) }}</span>
              <span class="min-w-0 flex-1">
                <span class="block break-words text-[15px] leading-tight text-(--text-hi)" [class.font-bold]="fresh" [class.font-medium]="!fresh">
                  @if (fresh) {
                    <span class="sr-only">{{ 'playlists.bell.new' | translate }} </span>
                  }
                  {{ whoKey(alert) | translate: who(alert) }}
                </span>
                <span class="mt-0.5 block text-xs text-(--text-muted)">
                  {{ (alert.myRank !== null ? 'playlists.bell.metaRank' : 'playlists.bell.meta') | translate: { title: alert.title, group: alert.groupName, rank: rankOf(alert) } }}
                </span>
              </span>
              @if (toPlay(alert)) {
                <span class="flex size-9 shrink-0 items-center justify-center rounded-full border-[1.5px] border-(--color-accent-3) text-(--color-accent-3)" aria-hidden="true" data-testid="notification-play">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
                </span>
              } @else if (fresh) {
                <span class="flex w-9 shrink-0 justify-center" aria-hidden="true"><span class="size-[9px] rounded-full bg-(--color-violet)" data-testid="notification-unread"></span></span>
              }
            </button>
          </li>
        }
      </ul>
    } @else {
      <p class="px-4 py-5 text-sm text-(--text-muted)" [attr.data-testid]="news.known() ? 'bell-empty' : 'bell-loading'">{{ (news.known() ? 'playlists.bell.empty' : 'playlists.bell.loading') | translate }}</p>
    }
  `,
})
export class BellNewsComponent {
  protected readonly news = inject(GroupNews);
  private readonly ref = inject(DialogRef);
  private readonly modal = inject(ModalService);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);
  private readonly root = inject(EnvironmentInjector);

  /** Ce qui était lu à l'ouverture : l'ordre s'y tient, une ligne lue ne saute pas sous le doigt. */
  private readonly seenAtOpen = this.news.bellSeen();
  protected readonly items = computed(() => {
    const items = this.news.bellItems();
    return [...items.filter(alert => isUnread(alert, this.seenAtOpen)), ...items.filter(alert => !isUnread(alert, this.seenAtOpen))];
  });
  protected readonly unreadCount = computed(() => this.news.unread().length);
  protected readonly toPlay = isToPlay;

  protected unread(alert: GroupAlert): boolean {
    return isUnread(alert, this.news.bellSeen());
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
    this.news.markRead(alert);
    this.ref.close();
    if (isToPlay(alert)) {
      void this.router.navigate(['/p', alert.code]);
      return;
    }
    // La bulle vient de se fermer : la feuille prend l'API des playlists d'un injecteur qui lui survit.
    this.modal.openSheet<'ended', GroupChallengeSheetData, GroupChallengeSheetComponent>(GroupChallengeSheetComponent, {
      data: { code: alert.code, groupId: alert.groupId, groupName: alert.groupName, title: alert.title },
      injector: Injector.create({ parent: this.root, providers: providePlaylistsApi() }),
    });
  }
}
