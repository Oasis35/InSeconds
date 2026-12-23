import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * La ligne « Comment ça marche ? » de l'accueil d'un joueur qui n'a encore terminé aucune partie : un simple lien discret et centré vers
 * `/how-it-works`, sous le bouton du défi (il en fait partie, ce n'est pas une zone de l'accueil). C'est la page qui pose la condition (aucune partie
 * terminée), pas ce composant.
 */
@Component({
  selector: 'app-how-it-works-tile',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <a routerLink="/how-it-works" data-testid="how-it-works-tile" class="flex min-h-11 items-center justify-center gap-1.5 text-sm font-bold text-(--text-muted) touch-manipulation">
      {{ 'shell.howItWorks.tile' | translate }} <span aria-hidden="true">›</span>
    </a>
  `,
})
export class HowItWorksTileComponent {}
