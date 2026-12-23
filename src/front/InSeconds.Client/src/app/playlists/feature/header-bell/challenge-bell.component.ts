import { ChangeDetectionStrategy, Component, Injector, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { SessionStore } from '../../../core/session/session.store';
import { ModalService } from '../../../ui/modal/modal.service';
import { GroupNews } from '../../data-access/group-news';
import { providePlaylistsApi } from '../../data-access/playlists.providers';
import { GroupAlert, alertKey, bellAlerts, isUnread } from '../../domain/group-alert';
import { PLAYLISTS_TESTER_PERMISSION } from '../../domain/tester';
import { GroupChallengeSheetComponent, GroupChallengeSheetData } from '../group-challenge-sheet/group-challenge-sheet.component';
import { NotificationsData, NotificationsSheetComponent } from '../notifications-sheet/notifications-sheet.component';

/**
 * La cloche de l'en-tête de l'accueil (`HEADER_BELL`) : « Léa te défie » et « ils ont joué ton défi ». Elle n'existe que s'il y a un défi reçu à jouer ou un défi envoyé qu'un autre membre a terminé ; tant qu'il y a du neuf,
 * elle gigote et porte le nombre de défis pas lus. La toucher ouvre la liste (tout est alors lu) ; un défi reçu mène à son jeu, un défi envoyé ouvre son détail.
 */
@Component({
  selector: 'app-challenge-bell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  providers: [providePlaylistsApi()],
  host: { class: 'contents' },
  styles: `
    .ringing { transform-origin: 50% 8%; animation: ring 3s ease-in-out infinite; }
    @keyframes ring { 0%, 40%, 100% { transform: rotate(0); } 4% { transform: rotate(18deg); } 9% { transform: rotate(-16deg); } 14% { transform: rotate(12deg); } 19% { transform: rotate(-9deg); } 24% { transform: rotate(6deg); } 30% { transform: rotate(-3deg); } }
    @media (prefers-reduced-motion: reduce) { .ringing { animation: none; } }
    :host-context(.no-anim) .ringing { animation: none; }
  `,
  template: `
    @if (items().length > 0) {
      <button type="button" class="relative flex size-11 items-center justify-center text-(--text-hi) touch-manipulation" data-testid="home-bell" (click)="open()"
              [attr.aria-label]="(unread() > 0 ? 'playlists.bell.openUnread' : 'playlists.bell.open') | translate: { count: unread() }">
        <svg [class.ringing]="unread() > 0" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/></svg>
        @if (unread() > 0) {
          <span class="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-(--color-violet) px-1 text-center text-xs font-bold leading-[18px] text-white" aria-hidden="true" data-testid="home-bell-count">{{ unread() }}</span>
        }
      </button>
    }
  `,
})
export class ChallengeBellComponent {
  private readonly session = inject(SessionStore);
  private readonly news = inject(GroupNews);
  private readonly modal = inject(ModalService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  protected readonly items = computed(() => (this.session.has(PLAYLISTS_TESTER_PERMISSION) ? bellAlerts(this.news.alerts()) : []));
  protected readonly unread = computed(() => this.items().filter(alert => isUnread(alert, this.news.bellSeen())).length);

  protected async open(): Promise<void> {
    const seen = this.news.bellSeen();
    const data: NotificationsData = { alerts: this.items(), unreadKeys: this.items().filter(alert => isUnread(alert, seen)).map(alertKey) };
    const list = this.modal.openSheet<GroupAlert, NotificationsData, NotificationsSheetComponent>(NotificationsSheetComponent, { data, injector: this.injector });
    this.news.markBellRead();
    const chosen = await firstValueFrom(list.closed);
    if (!chosen) return;
    if (!chosen.isMine) {
      await this.router.navigate(['/p', chosen.code]);
      return;
    }
    this.modal.openSheet<'ended', GroupChallengeSheetData, GroupChallengeSheetComponent>(GroupChallengeSheetComponent, {
      data: { code: chosen.code, groupId: chosen.groupId, groupName: chosen.groupName, title: chosen.title },
      injector: this.injector,
    });
  }
}
