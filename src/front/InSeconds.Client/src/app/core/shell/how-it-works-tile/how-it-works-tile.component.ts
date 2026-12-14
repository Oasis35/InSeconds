import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * La petite tuile « Comment ça marche ? » de l'accueil d'un joueur qui n'a encore terminé aucune partie : un lien d'une ligne vers `/how-it-works`,
 * en contour neutre (elle n'a aucun sens de couleur et ne doit pas concurrencer la carte du défi, seule tuile de focus). C'est la page qui pose la
 * condition (aucune partie terminée), pas cette tuile.
 */
@Component({
  selector: 'app-how-it-works-tile',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <a routerLink="/how-it-works" data-testid="how-it-works-tile"
       class="flex items-center justify-between gap-3 min-h-12 px-4 py-3 rounded-(--radius-card) touch-manipulation"
       style="background:var(--bg-surface);border:1px solid var(--border-neutral);color:var(--text-hi)">
      <span class="text-[15px] font-bold" style="font-family:var(--font-display)">{{ 'shell.howItWorks.tile' | translate }}</span>
      <span aria-hidden="true" class="text-xl leading-none" style="color:var(--text-light)">›</span>
    </a>
  `,
})
export class HowItWorksTileComponent {}
