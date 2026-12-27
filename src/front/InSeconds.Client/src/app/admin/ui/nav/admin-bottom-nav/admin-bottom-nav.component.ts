import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ADMIN_DOMAINS, AdminDomainId } from '../../../domain/admin-navigation';

/**
 * La barre du bas de l'admin sur téléphone : les quatre domaines (Pilotage, Jeux, Contenu, Communauté), icône et libellé, comme la barre du jeu. Chaque entrée prend la largeur de son libellé, et le reste se partage : « Communauté » n'est pas coupé à 320 px.
 * Le domaine allumé garde le fond `--bg-inactive` et le texte clair de l'onglet actif de l'admin (l'ambre est réservé au joueur). Changer de
 * domaine empile l'historique (le bouton Retour d'Android ne sort pas de l'admin) ; toucher le domaine déjà ouvert remplace l'adresse.
 */
@Component({
  selector: 'app-admin-bottom-nav',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="fixed bottom-0 inset-x-0 z-10 grid grid-flow-col gap-1 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      style="background:var(--bg-bar);backdrop-filter:var(--blur-tile);-webkit-backdrop-filter:var(--blur-tile);border-top:1px solid var(--border-medium)"
      [attr.aria-label]="'admin.nav.label' | translate" data-testid="admin-bottom-nav">
      @for (domain of domains; track domain.id) {
        <a [routerLink]="['/admin', domain.landing]" [replaceUrl]="domain.id === active()" [attr.data-testid]="'domain-' + domain.id"
          [attr.aria-current]="domain.id === active() ? 'page' : null" [class.is-active]="domain.id === active()"
          class="admin-domain min-w-0 min-h-11 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-xs font-medium transition-colors touch-manipulation">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            @switch (domain.id) {
              @case ('pilotage') { <path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/> }
              @case ('jeux') { <rect x="2.5" y="6.5" width="19" height="11" rx="5.5"/><path d="M7.5 10v4"/><path d="M5.5 12h4"/><path d="M15 13.2h.01"/><path d="M18 10.8h.01"/> }
              @case ('contenu') { <path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/> }
              @default { <circle cx="9" cy="8" r="3"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.6.1 4.1 1.5 4.5 4.3"/> }
            }
          </svg>
          <span class="max-w-full truncate">{{ domain.label | translate }}</span>
        </a>
      }
    </nav>
  `,
  styles: `
    .admin-domain { color: var(--text-muted); }
    .admin-domain.is-active { color: var(--text-hi); background: var(--bg-inactive); }
  `,
})
export class AdminBottomNavComponent {
  /** Le domaine de la page ouverte ; `null` hors de la navigation. */
  readonly active = input<AdminDomainId | null>(null);
  protected readonly domains = ADMIN_DOMAINS;
}
