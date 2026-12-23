import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';

/**
 * La tuile « crée un compte » d'un invité, sans cadre : un titre au « // » et une phrase que le mode donne (ce que le compte lui garde), « Créer un compte » et
 * « J'ai déjà un compte ». Une croix la ferme (`dismissible`) ; le mode décide quand elle
 * revient. `kind` n'est que l'étiquette posée sur la tuile (`data-kind`).
 */
@Component({
  selector: 'app-guest-account-tile',
  imports: [RouterLink, TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="relative flex flex-col gap-3" data-testid="guest-tile" [attr.data-kind]="kind()">
      <div class="flex flex-col gap-2" [class.pr-9]="dismissible()">
        <h2 class="slash-title font-(--font-display) text-[17px] font-extrabold text-(--text-hi)">{{ title() }}</h2>
        <p class="text-[15px] leading-snug text-(--text-muted)">{{ body() }}</p>
      </div>
      @if (dismissible()) {
        <button type="button" (click)="dismissed.emit()" [attr.aria-label]="'account.guestTile.dismiss' | translate" data-testid="guest-tile-dismiss"
          class="absolute -top-2.5 -right-2 w-11 h-11 flex items-center justify-center text-sm touch-manipulation text-(--text-muted)">✕</button>
      }
      <div class="flex flex-wrap items-center gap-x-4">
        <a appButton variant="neutral" routerLink="/account/login" data-testid="guest-tile-create">{{ 'account.guestTile.create' | translate }}</a>
        <a routerLink="/account/login" class="min-h-11 flex items-center text-sm underline underline-offset-2 text-(--text-light)"
          data-testid="guest-tile-login">{{ 'account.guestTile.haveAccount' | translate }}</a>
      </div>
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
