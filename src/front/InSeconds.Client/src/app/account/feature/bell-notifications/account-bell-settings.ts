import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { SessionStore } from '../../../core/session/session.store';
import { BellSettings } from '../../../core/shell/header-bell/bell-parts';
import { StoragePort } from '../../../core/storage/storage.port';
import { NotificationsApi } from '../../data-access/notifications.api';
import { NotificationsStore } from '../../data-access/notifications.store';
import { invitesToNotifications, isOff } from '../../domain/bell-invite';
import { NOTIFICATIONS_PERMISSION } from '../../domain/tester';
import { BellNotificationsComponent } from './bell-notifications.component';

/** Le joueur a déjà vu où s'activent les notifications (la même clé que l'ancien panneau : qui l'a vu n'est pas réinvité). */
export const INVITE_SEEN_KEY = 'inseconds.notifications-prompt';

/** Ce que le domaine donne à la cloche de l'accueil (`BELL_SETTINGS`) : les notifications de cet appareil, pour un testeur. */
@Injectable({ providedIn: 'root' })
export class AccountBellSettings implements BellSettings {
  private readonly store = inject(NotificationsStore);
  private readonly api = inject(NotificationsApi);
  private readonly session = inject(SessionStore);
  private readonly storage = inject(StoragePort);
  private readonly seen = signal(this.storage.get(INVITE_SEEN_KEY) !== null);

  readonly available = computed(() => this.store.status() !== 'unavailable');
  readonly row = BellNotificationsComponent;

  constructor() {
    // L'état de cet appareil, relu quand le compte change.
    effect(() => {
      if (this.session.player()?.id && this.session.has(NOTIFICATIONS_PERMISSION)) untracked(() => void this.store.load());
    });
  }

  invites(gamesPlayed: number): boolean {
    return invitesToNotifications({ status: this.store.status(), gamesPlayed, seen: this.seen() });
  }

  opened(): void {
    if (!isOff(this.store.status())) return;
    void this.api.reportPrompt('shown');
    this.seen.set(true);
    this.storage.set(INVITE_SEEN_KEY, '1');
  }
}
