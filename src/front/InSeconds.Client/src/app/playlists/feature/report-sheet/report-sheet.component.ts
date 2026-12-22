import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ClientDescription } from '../../../core/diagnostics/client-description';
import { AppError } from '../../../core/errors/app-error';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { PlaylistsApi } from '../../data-access/playlists.api';

export interface ReportSheetData {
  /** Le code du dernier défi de la playlist (celui de « Tes playlists ») : il désigne la playlist. */
  readonly code: string;
}

/** La même borne que l'API (`ReportPlaylistProblemValidator`). */
export const REPORT_MAX_LENGTH = 2000;

/**
 * « Signaler un problème » sur une playlist, dans un panneau bas : le joueur écrit, on dit ce qui part (son message, son adresse, des infos sur la playlist), et « Envoyer »
 * fait partir un mail à l'éditeur. Parti : un merci remplace le champ. Pas parti : l'erreur se dit au-dessus du bouton, le texte reste. Réservé au créateur de la playlist
 * (un compte), comme l'API. S'ouvre par `ModalService.openSheet` avec l'injecteur de la page (`PlaylistsApi` est fourni par la route).
 */
@Component({
  selector: 'app-report-sheet',
  imports: [TranslatePipe, ButtonComponent, ErrorMessageComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <app-modal-frame [title]="'playlists.report.title' | translate">
      <div role="status">
        @if (sent()) {
          <p class="py-2 text-center" style="color:var(--color-success)" data-testid="report-sent">{{ 'playlists.report.sent' | translate }}</p>
        }
      </div>
      @if (!sent()) {
        <label class="flex flex-col gap-1.5" style="color:var(--text-light)">
          {{ 'playlists.report.label' | translate }}
          <textarea class="app-input" rows="4" cdkFocusInitial data-testid="report-text" aria-describedby="report-note" [maxLength]="maxLength" [readOnly]="sending()"
                    [value]="message()" (input)="message.set($any($event.target).value)"></textarea>
        </label>
        <p id="report-note" class="mt-3 text-[13px] leading-snug" style="color:var(--text-muted)">{{ 'playlists.report.note' | translate }}</p>
        @if (error(); as error) {
          <app-error-message class="mt-3 block" data-testid="report-error" [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" />
        }
      }
      <div modalActions class="flex flex-col gap-2.5 pt-5">
        @if (!sent()) {
          <button #sendButton appButton type="button" [block]="true" data-testid="report-send" [disabled]="!canSend()" (click)="send()">
            {{ (sending() ? 'playlists.report.sending' : 'playlists.report.send') | translate }}
          </button>
        }
        <button #close appButton type="button" variant="neutral" [block]="true" data-testid="report-close" [disabled]="sending()" (click)="ref.close()">{{ 'playlists.warn.close' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class ReportSheetComponent {
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly data = inject<ReportSheetData>(DIALOG_DATA);
  private readonly api = inject(PlaylistsApi);
  private readonly client = inject(ClientDescription);
  private readonly injector = inject(Injector);
  private readonly sendButton = viewChild<string, ElementRef<HTMLButtonElement>>('sendButton', { read: ElementRef });
  private readonly closeButton = viewChild.required<string, ElementRef<HTMLButtonElement>>('close', { read: ElementRef });

  protected readonly maxLength = REPORT_MAX_LENGTH;
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly message = signal('');
  protected readonly sending = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<AppError | null>(null);
  protected readonly canSend = computed(() => !this.sending() && this.message().trim() !== '');

  protected async send(): Promise<void> {
    if (!this.canSend()) return;
    this.sending.set(true);
    // Fermer pendant l'envoi perdrait le résultat : le joueur ne saurait pas si son message est parti.
    this.ref.disableClose = true;
    this.error.set(null);
    const outcome = await this.api.report(this.data.code, this.message(), this.client.describe());
    this.sending.set(false);
    this.ref.disableClose = false;
    if (outcome.kind === 'failed') {
      this.error.set(outcome.error);
      // Désactivé pendant l'envoi, « Envoyer » a pu perdre le focus : il le reprend pour réessayer.
      afterNextRender(() => this.sendButton()?.nativeElement.focus(), { injector: this.injector });
      return;
    }
    this.sent.set(true);
    // « Envoyer » a disparu avec le focus : il passe au seul bouton qui reste.
    afterNextRender(() => this.closeButton().nativeElement.focus(), { injector: this.injector });
  }
}
