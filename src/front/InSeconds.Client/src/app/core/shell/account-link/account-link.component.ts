import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../session/session.store';
import { ShellChromeStore } from '../shell-chrome.store';

/**
 * L'accès à l'admin dans l'en-tête (compte admin seulement) : un bouclier gris au trait, sans cadre ni lueur. Un point plein s'y pose une fois l'état
 * technique lu (`ShellChromeStore.adminAlerts`, posé par l'admin) : vert quand tout va bien, rouge dès une alerte ; leur nombre est dans le nom accessible.
 * Le compte (« Profil », « Connexion » pour un invité) et « Contribuer » sont dans la barre du bas. Rien tant que l'identité n'est pas lue.
 */
@Component({
  selector: 'app-account-link',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.loaded() && session.isLinked() && session.isAdmin()) {
      <a routerLink="/admin" class="relative flex size-11 shrink-0 items-center justify-center text-(--text-light) touch-manipulation hover:opacity-70" data-testid="header-admin"
         [attr.aria-label]="label() | translate: { count: alerts() }" [title]="'shell.header.admin' | translate">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 7.8-8 9-4.5-1.2-8-4-8-9V6z"/></svg>
        @if (alerts() !== null) {
          <span class="header-admin-dot absolute right-2 top-2 size-2.5 rounded-full" data-testid="header-admin-dot" aria-hidden="true"
                [style.background]="alerts()! > 0 ? 'var(--color-fail)' : 'var(--color-success)'"></span>
        }
      </a>
    }
  `,
  styles: `
    :host { display: block; }
    /* Le point garde sa couleur en contraste élevé de Windows (sinon il prendrait celle du texte). */
    .header-admin-dot { forced-color-adjust: none; }
  `,
})
export class AccountLinkComponent {
  protected readonly session = inject(SessionStore);
  /** Le nombre d'alertes de l'admin, `null` tant qu'il n'est pas lu : pas de point. */
  protected readonly alerts = inject(ShellChromeStore).adminAlerts;
  /** Le nom accessible dit aussi l'état que le point montre : la couleur seule ne se lit pas. */
  protected readonly label = computed(() => {
    const count = this.alerts();
    if (count === null) return 'shell.header.admin';
    return count > 0 ? 'shell.header.adminAlerts' : 'shell.header.adminOk';
  });
}
