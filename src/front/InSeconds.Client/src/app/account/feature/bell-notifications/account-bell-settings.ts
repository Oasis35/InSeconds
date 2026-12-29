import { Injectable, computed, inject } from '@angular/core';
import { BellSettings } from '../../../core/shell/header-bell/bell-parts';
import { NotificationInvite } from '../../data-access/notification-invite';
import { NotificationsApi } from '../../data-access/notifications.api';
import { NotificationsStore } from '../../data-access/notifications.store';
import { invitesToNotifications, isOff } from '../../domain/bell-invite';
import { BellNotificationsComponent } from './bell-notifications.component';

/** Ce que le domaine donne à la cloche de l'accueil (`BELL_SETTINGS`) : les notifications de cet appareil, pour un testeur. */
@Injectable({ providedIn: 'root' })
export class AccountBellSettings implements BellSettings {
  private readonly store = inject(NotificationsStore);
  private readonly invite = inject(NotificationInvite);
  private readonly api = inject(NotificationsApi);

  readonly available = computed(() => this.store.status() !== 'unavailable');
  readonly row = BellNotificationsComponent;

  refresh(): void {
    void this.store.load();
  }

  invites(gamesPlayed: number): boolean {
    return invitesToNotifications({ status: this.store.status(), gamesPlayed, seen: this.invite.seen() });
  }

  opened(): void {
    this.store.forgetFailure();
    if (isOff(this.store.status()) && !this.invite.seen()) {
      void this.api.reportPrompt('shown');
      this.invite.markSeen();
    }
    this.refresh();
  }
}
