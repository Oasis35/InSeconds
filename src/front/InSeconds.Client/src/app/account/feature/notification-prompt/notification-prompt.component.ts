import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, untracked } from '@angular/core';
import { todayUtc } from '../../../core/game-day/game-day';
import { SessionStore } from '../../../core/session/session.store';
import { StoragePort } from '../../../core/storage/storage.port';
import { ModalPresence } from '../../../ui/modal/modal-presence';
import { ModalService } from '../../../ui/modal/modal.service';
import { parsePromptMemory, shouldPrompt } from '../../domain/notification-prompt';
import { NotificationsApi } from '../../data-access/notifications.api';
import { NotificationsStore } from '../../data-access/notifications.store';
import { InstallFirstDialog } from '../install-first/install-first.dialog';
import { NOTIFICATIONS_PERMISSION } from '../notification-button/notification-button.component';
import { NotificationPromptData, NotificationPromptDialog } from './notification-prompt.dialog';

export const PROMPT_STORAGE_KEY = 'inseconds.notifications-prompt';

/** Le temps de voir son résultat avant que le panneau ne monte. */
export const PROMPT_DELAY_MS = 2500;

/**
 * Sans rien afficher elle-même, ouvre « Activer les notifications ? » sur l'accueil : après la 3e partie finie, à un testeur qui n'a rien
 * activé, jamais par-dessus une autre fenêtre. « Plus tard » le ramène une fois, 14 jours après (gardé dans le navigateur).
 */
@Component({
  selector: 'app-notification-prompt',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class NotificationPromptComponent {
  /** Les parties terminées, celle du jour comprise ; `null` tant qu'on ne sait pas. */
  readonly gamesPlayed = input<number | null>(null);

  private readonly store = inject(NotificationsStore);
  private readonly api = inject(NotificationsApi);
  private readonly session = inject(SessionStore);
  private readonly storage = inject(StoragePort);
  private readonly modal = inject(ModalService);
  private readonly presence = inject(ModalPresence);
  private readonly tester = computed(() => this.session.permissions().includes(NOTIFICATIONS_PERMISSION));
  private opened = false;

  private readonly due = computed(() => this.tester() && shouldPrompt({
    status: this.store.status(),
    gamesPlayed: this.gamesPlayed() ?? 0,
    memory: parsePromptMemory(this.storage.get(PROMPT_STORAGE_KEY)),
    today: todayUtc(new Date()),
  }));

  constructor() {
    effect(() => {
      if (this.tester()) untracked(() => void this.store.load());
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      clearTimeout(timer);
      if (!this.due() || this.presence.open() || this.opened) return;
      timer = setTimeout(() => this.show(), PROMPT_DELAY_MS);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  private show(): void {
    this.opened = true;
    const memory = parsePromptMemory(this.storage.get(PROMPT_STORAGE_KEY));
    this.storage.set(PROMPT_STORAGE_KEY, JSON.stringify({ count: (memory?.count ?? 0) + 1, shownOn: todayUtc(new Date()) }));
    void this.api.reportPrompt('shown');

    let accepted = false;
    const data: NotificationPromptData = {
      accept: () => {
        accepted = true;
        void this.api.reportPrompt('accepted');
        if (this.store.status() === 'needs-install') this.modal.openSheet(InstallFirstDialog);
        else void this.store.enable();
      },
    };
    this.modal.openSheet<void, NotificationPromptData>(NotificationPromptDialog, { data }).closed.subscribe(() => {
      if (!accepted) void this.api.reportPrompt('later');
    });
  }
}
