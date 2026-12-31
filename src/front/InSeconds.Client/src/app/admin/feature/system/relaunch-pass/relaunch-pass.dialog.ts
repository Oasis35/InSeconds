import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { AppError, toAppError } from '../../../../core/errors/app-error';
import { errorMessageKey } from '../../../../core/errors/error-messages';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ErrorMessageComponent } from '../../../../ui/error-message/error-message.component';
import { ModalFrameComponent } from '../../../../ui/modal/modal-frame.component';
import { NotificationRunsApi } from '../../../data-access/notification-runs.api';
import { LocalizedText, NotificationPass, RelaunchPreview, localized, pluralForm } from '../../../domain/notification-runs';

export interface RelaunchPassData {
  readonly passes: readonly NotificationPass[];
  /** Le passage choisi à l'ouverture (le dernier passé) ; sinon le premier de la journée. */
  readonly selected: string | null;
  readonly lang: string;
}

/**
 * Relancer à la main un passage des notifications, pour tout le monde : un bloc par passage que l'API déclare, le nombre d'appareils que
 * l'envoi préviendrait, puis la confirmation. Rend `true` si la relance est partie.
 */
@Component({
  selector: 'app-relaunch-pass-dialog',
  imports: [TranslatePipe, ButtonComponent, ErrorMessageComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'admin.system.notifications.dialog.title' | translate">
      <fieldset class="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]" [class.grid-cols-2]="data.passes.length === 2">
        <legend class="sr-only">{{ 'admin.system.notifications.dialog.choice' | translate }}</legend>
        @for (pass of data.passes; track pass.key) {
          @let active = selected() === pass.key;
          <label class="flex flex-col items-center justify-center text-center rounded-(--radius-button) px-3 py-2.5 min-h-11 cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--color-accent-3) has-disabled:opacity-45 has-disabled:cursor-not-allowed"
            style="border:1px solid" [style.border-color]="active ? 'var(--text-hi)' : 'var(--border-medium)'" [style.color]="active ? 'var(--text-hi)' : 'var(--text-muted)'"
            data-testid="relaunch-pass">
            <input type="radio" name="relaunch-pass" class="sr-only" [value]="pass.key" [checked]="active" [disabled]="sending()" (change)="select(pass.key)" />
            <span class="font-semibold">{{ nameOf(pass.name) }}</span>
            <span class="text-xs">{{ kindsOf(pass) }}</span>
          </label>
        }
      </fieldset>

      <div class="mt-4 min-h-11" aria-live="polite" data-testid="relaunch-preview">
        @if (preview(); as counts) {
          <p class="text-base text-(--text-hi)">
            {{ (counts.toSend === 0 ? 'admin.system.notifications.dialog.nobody' : 'admin.system.notifications.dialog.toSend.' + form(counts.toSend)) | translate: { count: counts.toSend } }}
          </p>
          @if (counts.alreadySent > 0) {
            <p class="text-xs">{{ 'admin.system.notifications.dialog.alreadySent.' + form(counts.alreadySent) | translate: { count: counts.alreadySent } }}</p>
          }
        } @else if (!error()) {
          <p class="text-(--text-muted)">{{ 'admin.system.notifications.dialog.counting' | translate }}</p>
        }
        @if (error(); as failure) {
          <app-error-message [messageKey]="messageKey(failure.code)" [traceId]="failure.traceId" />
        }
      </div>

      <div modalActions class="flex flex-wrap gap-3 pt-5">
        <button appButton type="button" variant="secondary" class="flex-1 px-2!" [disabled]="sending()" (click)="ref.close(false)">{{ 'admin.system.notifications.dialog.cancel' | translate }}</button>
        <button appButton type="button" class="flex-[1.6] px-2! whitespace-nowrap" [disabled]="!preview()?.toSend || sending()" (click)="send()" data-testid="relaunch-send">
          {{ (preview()?.toSend ? 'admin.system.notifications.dialog.sendTo' : 'admin.system.notifications.dialog.send') | translate: { count: preview()?.toSend } }}
        </button>
      </div>
    </app-modal-frame>
  `,
})
export class RelaunchPassDialog implements OnInit {
  protected readonly data = inject<RelaunchPassData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly api = inject(NotificationRunsApi);

  protected readonly selected = signal(this.data.passes.find(pass => pass.key === this.data.selected)?.key ?? this.data.passes[0]?.key ?? '');
  /** `null` pendant le calcul, ou s'il a échoué. */
  protected readonly preview = signal<RelaunchPreview | null>(null);
  protected readonly error = signal<AppError | null>(null);
  protected readonly sending = signal(false);
  protected readonly messageKey = errorMessageKey;

  ngOnInit(): void {
    void this.select(this.selected());
  }

  protected async select(pass: string): Promise<void> {
    this.selected.set(pass);
    this.preview.set(null);
    this.error.set(null);
    try {
      const preview = await this.api.preview(pass);
      // Une réponse arrivée après un autre choix ne compte plus.
      if (this.selected() === pass) this.preview.set(preview);
    } catch (error) {
      const failure = await toAppError(error);
      if (this.selected() === pass) this.error.set(failure);
    }
  }

  protected async send(): Promise<void> {
    if (this.sending()) return;
    this.sending.set(true);
    // L'envoi ne s'annule plus : la fenêtre attend sa réponse.
    this.ref.disableClose = true;
    this.error.set(null);
    try {
      await this.api.relaunch(this.selected());
      this.ref.close(true);
    } catch (error) {
      this.error.set(await toAppError(error));
      this.sending.set(false);
      this.ref.disableClose = false;
    }
  }

  protected form(count: number): 'one' | 'other' {
    return pluralForm(count, this.data.lang);
  }

  protected nameOf(text: LocalizedText): string {
    return localized(text, this.data.lang);
  }

  protected kindsOf(pass: NotificationPass): string {
    return pass.kinds.map(kind => this.nameOf(kind)).join(', ');
  }
}
