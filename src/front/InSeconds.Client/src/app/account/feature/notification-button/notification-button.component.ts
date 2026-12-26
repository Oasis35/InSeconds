import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ModalService } from '../../../ui/modal/modal.service';
import { NOTIFICATIONS_PERMISSION } from '../../domain/tester';
import { NotificationsStore } from '../../data-access/notifications.store';
import { InstallFirstDialog } from '../install-first/install-first.dialog';

/**
 * Sous le compte à rebours de l'accueil : « Notifications » pour activer, puis « Activées » ou « Bloquées ». Rien pour qui n'a pas le droit
 * testeur, ni dans un navigateur qui ne sait pas recevoir.
 */
@Component({
  selector: 'app-notification-button',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-end' },
  template: `
    @switch (tester() ? store.status() : 'unavailable') {
      @case ('unavailable') {}
      @case ('on') {
        <p class="mt-2 flex items-center gap-1.5 text-[13px] text-(--text-muted)" data-testid="notifications-on">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" /></svg>
          {{ 'account.notifications.on' | translate }}
        </p>
      }
      @case ('blocked') {
        <p class="mt-2 flex items-center gap-1.5 text-[13px] text-(--text-muted)" data-testid="notifications-blocked">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 00-9.3-5M6 8c0 7-3 9-3 9h14M13.7 21a2 2 0 01-3.4 0M3 3l18 18" /></svg>
          {{ 'account.notifications.blocked' | translate }}
        </p>
      }
      @default {
        <!-- Contour cyan voulu (maquette validée), d'où le bouton hors appButton. Sans la cloche à 320 px, pour ne pas pousser le score. -->
        <button type="button" (click)="activate()" [disabled]="store.busy()" data-testid="notifications-button"
          class="mt-2 flex min-h-11 items-center gap-1.5 rounded-(--radius-button) px-3 @max-[19rem]:px-2 @max-[19rem]:[&>svg]:hidden text-[13px] font-semibold text-(--core-cyan) cursor-pointer touch-manipulation disabled:opacity-60"
          style="border:1px solid var(--core-cyan)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" /></svg>
          {{ 'account.notifications.button' | translate }}
        </button>
      }
    }
    @if (tester() && store.failed()) {
      <p class="mt-1 text-[13px] text-(--text-muted)" role="alert">{{ (store.failed() === 'push' ? 'account.notifications.pushFailed' : 'account.notifications.failed') | translate }}</p>
    }
  `,
})
export class NotificationButtonComponent {
  protected readonly store = inject(NotificationsStore);
  private readonly session = inject(SessionStore);
  private readonly modal = inject(ModalService);
  protected readonly tester = computed(() => this.session.permissions().includes(NOTIFICATIONS_PERMISSION));

  constructor() {
    effect(() => {
      if (this.tester()) void this.store.load();
    });
  }

  protected activate(): void {
    if (this.store.status() === 'needs-install') this.modal.openSheet(InstallFirstDialog);
    else void this.store.enable();
  }
}
