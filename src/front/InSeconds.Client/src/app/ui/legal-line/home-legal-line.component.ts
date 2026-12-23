import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * La ligne discrète des liens du bas (les règles, les mentions légales, la confidentialité, le contact), posée sous les cartes de l'accueil : ils ont
 * quitté la barre du bas, qui ne porte plus que les quatre pages du joueur.
 */
@Component({
  selector: 'app-home-legal-line',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <nav class="flex flex-wrap justify-center gap-x-4 px-4 pt-3 pb-1 text-[13px]" data-testid="home-legal-line"
      style="font-family:var(--font-body);color:var(--text-muted)">
      <a routerLink="/how-it-works" class="inline-flex min-h-11 items-center whitespace-nowrap hover:underline" style="color:inherit">{{ 'ui.legalLine.rules' | translate }}</a>
      <a routerLink="/legal" class="inline-flex min-h-11 items-center whitespace-nowrap hover:underline" style="color:inherit">{{ 'ui.legalLine.legal' | translate }}</a>
      <a routerLink="/privacy" class="inline-flex min-h-11 items-center whitespace-nowrap hover:underline" style="color:inherit">{{ 'ui.legalLine.privacy' | translate }}</a>
      <a href="mailto:contact@inseconds.cc" class="inline-flex min-h-11 items-center whitespace-nowrap hover:underline" style="color:inherit">{{ 'ui.legalLine.contact' | translate }}</a>
    </nav>
  `,
})
export class HomeLegalLineComponent {}
