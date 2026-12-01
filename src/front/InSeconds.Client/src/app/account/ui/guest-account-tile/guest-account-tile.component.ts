import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';

/**
 * La tuile « crée un compte » d'un invité : un titre et une phrase que le mode donne (ce que le compte lui garde), « Créer un compte » et
 * « J'ai déjà un compte ». L'icône se pose dans l'emplacement `tileIcon`. Une croix la ferme (`dismissible`) ; le mode décide quand elle
 * revient. `kind` n'est que l'étiquette posée sur la tuile (`data-kind`).
 */
@Component({
  selector: 'app-guest-account-tile',
  imports: [RouterLink, TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="relative rounded-(--radius-card) p-5 flex flex-col gap-3" data-testid="guest-tile" [attr.data-kind]="kind()"
      style="background:var(--bg-surface);border:1px solid var(--border-medium)">
      <div class="flex items-start gap-3" [class.pr-9]="dismissible()">
        <span class="shrink-0 mt-0.5 text-xl"><ng-content select="[tileIcon]" /></span>
        <div class="min-w-0 flex flex-col gap-1">
          <h2 class="text-base font-semibold" style="font-family:var(--font-body);color:var(--text-hi)">{{ title() }}</h2>
          <p class="text-[13px] leading-snug" style="color:var(--text-muted)">{{ body() }}</p>
        </div>
      </div>
      @if (dismissible()) {
        <button type="button" (click)="dismissed.emit()" [attr.aria-label]="'account.guestTile.dismiss' | translate" data-testid="guest-tile-dismiss"
          class="absolute top-1 right-1 w-11 h-11 flex items-center justify-center text-sm touch-manipulation" style="color:var(--text-muted)">✕</button>
      }
      <a appButton variant="neutral" [block]="true" routerLink="/account/login" data-testid="guest-tile-create">{{ 'account.guestTile.create' | translate }}</a>
      <a routerLink="/account/login" class="self-center min-h-11 flex items-center text-[13px] underline underline-offset-2" style="color:var(--text-light)"
        data-testid="guest-tile-login">{{ 'account.guestTile.haveAccount' | translate }}</a>
    </section>
  `,
})
export class GuestAccountTileComponent {
  /** L'étiquette de la tuile (`data-kind`), pour les tests et les mesures. */
  readonly kind = input('');
  readonly title = input.required<string>();
  readonly body = input.required<string>();
  /** La croix qui ferme la tuile. */
  readonly dismissible = input(true);
  readonly dismissed = output<void>();
}
