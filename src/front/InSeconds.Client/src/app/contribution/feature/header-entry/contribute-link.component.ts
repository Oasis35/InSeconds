import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * « Contribuer » dans l'en-tête, à côté d'« Admin » (`HEADER_CONTRIBUTE`, chargé pour un compte qui a le droit `catalogue.contribute`) : le mot
 * dans un rectangle à contour neutre, de la hauteur du rond Instagram, comme « Admin ». Sur un très petit téléphone, une note de musique le
 * remplace pour que l'en-tête ne déborde pas ; le nom accessible reste le mot.
 */
@Component({
  selector: 'app-contribute-link',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/contribuer" class="header-contribute" data-testid="header-contribute" [attr.aria-label]="'contribution.header.label' | translate">
      <span class="header-contribute-word" aria-hidden="true">{{ 'contribution.header.label' | translate }}</span>
      <span class="header-contribute-note" aria-hidden="true">♪</span>
    </a>
  `,
  styles: `
    :host { display: contents; }
    .header-contribute {
      display: flex; align-items: center; justify-content: center; height: 2.5rem; padding: 0 0.875rem; flex-shrink: 0;
      border-radius: var(--radius-button); border: 1px solid var(--border-neutral); color: var(--text-light);
      font-size: 0.875rem; font-weight: 500; text-decoration: none; white-space: nowrap; touch-action: manipulation;
    }
    .header-contribute:hover { opacity: 0.7; }
    .header-contribute:focus-visible { outline: 2px solid var(--color-accent-3); outline-offset: 2px; }
    .header-contribute-note { display: none; }
    @media (max-width: 359px) {
      .header-contribute { padding: 0 0.75rem; }
      .header-contribute-word { display: none; }
      .header-contribute-note { display: inline; }
    }
  `,
})
export class ContributeLinkComponent {}
