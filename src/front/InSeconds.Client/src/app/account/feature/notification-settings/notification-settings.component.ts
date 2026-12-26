import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ModalService } from '../../../ui/modal/modal.service';
import { typeLabelKey } from '../../domain/notifications';
import { NotificationsStore } from '../../data-access/notifications.store';
import { InstallFirstDialog } from '../install-first/install-first.dialog';
import { NOTIFICATIONS_PERMISSION } from '../../domain/tester';

/** Le bloc « Notifications » du profil : une ligne et un interrupteur par sorte, pour cet appareil. */
@Component({
  selector: 'app-notification-settings',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (tester() && store.status() !== 'unavailable') {
      <section class="flex flex-col" data-testid="profile-notifications" aria-labelledby="notifications-title">
        <h2 id="notifications-title" class="slash-title m-0 text-xl font-extrabold text-(--text-hi)" style="font-family:var(--font-display)">{{ 'account.notifications.title' | translate }}</h2>
        @if (store.status() === 'blocked') {
          <p class="pt-3 text-sm text-(--text-muted)" data-testid="profile-notifications-blocked">{{ 'account.notifications.blockedHint' | translate }}</p>
        } @else {
          @for (type of store.types(); track type; let first = $first) {
            @let active = store.activeTypes().includes(type);
            <div class="flex min-h-14 items-center justify-between gap-3" [style.border-top]="first ? null : '1px solid var(--border-medium)'">
              <span class="text-sm text-(--text-body)" [id]="'notification-' + type">{{ label(type) | translate }}</span>
              <button type="button" role="switch" [attr.aria-checked]="active" [attr.aria-labelledby]="'notification-' + type" [disabled]="store.busy()"
                (click)="toggle(type, !active)" [attr.data-testid]="'notification-switch-' + type"
                class="flex min-h-11 w-13 shrink-0 items-center cursor-pointer touch-manipulation disabled:opacity-60">
                <span class="flex h-7 w-13 items-center rounded-full px-0.5" [class.justify-end]="active"
                  [style.border]="active ? '1px solid var(--color-accent-3)' : '1px solid var(--border-neutral)'">
                  <span class="size-5 rounded-full" [style.background]="active ? 'var(--color-accent-3)' : 'var(--text-muted)'"></span>
                </span>
              </button>
            </div>
          }
        }
        @if (store.failed()) {
          <p class="text-sm text-(--text-muted)" role="alert">{{ 'account.notifications.failed' | translate }}</p>
        }
      </section>
    }
  `,
})
export class NotificationSettingsComponent {
  protected readonly store = inject(NotificationsStore);
  private readonly session = inject(SessionStore);
  private readonly modal = inject(ModalService);
  protected readonly tester = computed(() => this.session.permissions().includes(NOTIFICATIONS_PERMISSION));
  protected readonly label = typeLabelKey;

  constructor() {
    effect(() => {
      if (this.tester()) void this.store.load();
    });
  }

  protected toggle(type: string, on: boolean): void {
    if (this.store.status() === 'needs-install') this.modal.openSheet(InstallFirstDialog);
    else void this.store.setType(type, on);
  }
}
