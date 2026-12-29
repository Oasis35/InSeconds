import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ModalService } from '../../../ui/modal/modal.service';
import { NotificationsApi } from '../../data-access/notifications.api';
import { NotificationsStore } from '../../data-access/notifications.store';
import { InstallFirstDialog } from '../install-first/install-first.dialog';

/** « Recevoir les notifications » au pied de la bulle de la cloche : un seul interrupteur, pour cet appareil. Bloquées par le navigateur, la ligne dit comment les débloquer. */
@Component({
  selector: 'app-bell-notifications',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (store.status() === 'blocked') {
      <div class="flex min-h-13 items-center gap-3" data-testid="notifications-blocked">
        <span class="flex w-[42px] shrink-0 justify-center text-(--text-hi)" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-9.3-5M6 8c0 7-3 9-3 9h14M13.7 21a2 2 0 0 1-3.4 0M3 3l18 18" /></svg>
        </span>
        <span class="flex-1 text-sm font-semibold text-(--text-hi)">{{ 'account.notifications.blocked' | translate }}</span>
        <button type="button" class="min-h-11 shrink-0 text-sm font-bold text-(--color-accent-3) underline underline-offset-3 cursor-pointer touch-manipulation" data-testid="notifications-unblock"
          [attr.aria-expanded]="help()" (click)="help.set(!help())">{{ 'account.notifications.unblock' | translate }}</button>
      </div>
      @if (help()) {
        <p class="pb-3 pl-[54px] text-sm text-(--text-light)" data-testid="notifications-unblock-help">{{ 'account.notifications.blockedHint' | translate }}</p>
      }
    } @else if (store.status() !== 'unavailable') {
      @let active = store.status() === 'on';
      <!-- Toute la ligne bascule. -->
      <button type="button" role="switch" [attr.aria-checked]="active" [disabled]="store.busy()" (click)="toggle(!active)" data-testid="notifications-switch"
        class="flex min-h-13 w-full items-center gap-3 text-left cursor-pointer touch-manipulation disabled:opacity-60">
        <span class="flex w-[42px] shrink-0 justify-center text-(--text-hi)" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" /></svg>
        </span>
        <span class="flex-1 text-sm font-semibold text-(--text-hi)">{{ 'account.notifications.toggle' | translate }}</span>
        <span class="flex h-7 w-12 shrink-0 items-center rounded-full px-[3px]" aria-hidden="true" [class.justify-end]="active"
          [style.border]="active ? '2px solid var(--color-accent-3)' : '2px solid var(--text-light)'" [style.background]="active ? 'var(--color-accent-3)' : 'transparent'">
          <span class="rounded-full" [class]="active ? 'size-[18px]' : 'size-4'" [style.background]="active ? 'var(--text-on-orange)' : 'var(--text-light)'"></span>
        </span>
      </button>
    }
    @if (store.failed()) {
      <p class="pb-3 pl-[54px] text-sm text-(--text-light)" role="alert">{{ (store.failed() === 'push' ? 'account.notifications.pushFailed' : 'account.notifications.failed') | translate }}</p>
    }
  `,
})
export class BellNotificationsComponent {
  protected readonly store = inject(NotificationsStore);
  private readonly api = inject(NotificationsApi);
  private readonly modal = inject(ModalService);
  private readonly bubble = inject(DialogRef);
  /** Comment débloquer, déplié. */
  protected readonly help = signal(false);

  /** Le navigateur n'accepte de demander l'autorisation que dans le toucher même : rien n'est attendu avant `enable`. */
  protected async toggle(on: boolean): Promise<void> {
    if (this.store.status() === 'needs-install') {
      this.bubble.close();
      this.modal.openSheet(InstallFirstDialog);
      return;
    }
    if (!on) {
      await this.store.disable();
      return;
    }
    await this.store.enable();
    if (this.store.status() === 'on') void this.api.reportPrompt('accepted');
    // La demande du navigateur fermée ou refusée ; un échec technique n'est pas un choix.
    else if (!this.store.failed()) void this.api.reportPrompt('later');
  }
}
