import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * La ligne « Comment ça marche ? » de l'accueil d'un joueur qui n'a encore terminé aucune partie : un lien d'une ligne vers `/how-it-works`, sans
 * cadre, au « // » violet. C'est la page qui pose la condition (aucune partie terminée), pas ce composant.
 */
@Component({
  selector: 'app-how-it-works-tile',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <a routerLink="/how-it-works" data-testid="how-it-works-tile" class="flex min-h-12 items-center justify-between gap-3 text-(--text-hi) touch-manipulation">
      <span class="slash-title font-(--font-display) text-[17px] font-extrabold" style="--mk:var(--color-violet)">{{ 'shell.howItWorks.tile' | translate }}</span>
      <span aria-hidden="true" class="text-xl leading-none text-(--text-light)">›</span>
    </a>
  `,
})
export class HowItWorksTileComponent {}
