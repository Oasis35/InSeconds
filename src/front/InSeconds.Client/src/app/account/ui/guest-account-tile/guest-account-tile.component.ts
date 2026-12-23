import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { ButtonComponent } from '../../../ui/button/button.component';

/**
 * La tuile « crée un compte » d'un invité, sans cadre : une petite tuile chiffrée, un titre et une phrase que le mode donne (ce que le compte lui garde), « Créer un compte » et
 * « J'ai déjà un compte ». Une croix la ferme (`dismissible`) ; le mode décide quand elle
 * revient. `kind` n'est que l'étiquette posée sur la tuile (`data-kind`).
 */
@Component({
  selector: 'app-guest-account-tile',
  imports: [RouterLink, TranslatePipe, ButtonComponent, BlockTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="relative flex flex-col gap-3" data-testid="guest-tile" [attr.data-kind]="kind()">
      <div class="flex items-center gap-3.5" [class.pr-9]="dismissible()">
        @if (tile(); as tile) { <app-block-tile [top]="tile.top" [value]="tile.value" data-testid="guest-tile-count" /> }
        <h2 class="min-w-0 font-(--font-display) text-lg font-extrabold leading-tight text-(--text-hi)" [class.slash-title]="!tile()">{{ title() }}</h2>
      </div>
      <p class="text-[15px] leading-snug text-(--text-muted)">{{ body() }}</p>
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
  /** La petite tuile chiffrée devant le titre (« série / 4 »), déjà traduite ; sans chiffre à montrer, le titre garde son « // ». */
  readonly tile = input<{ readonly top: string; readonly value: number } | null>(null);
  /** La croix qui ferme la tuile. */
  readonly dismissible = input(true);
  readonly dismissed = output<void>();
}
