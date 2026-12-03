import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminTool } from '../../../domain/admin-navigation';

/**
 * Le bouton icône de l'outil d'un domaine (les Sources du sas, dans Contenu) : à droite du contrôle segmenté sur téléphone, à droite du
 * titre du domaine dans le rail sur PC. Cible de 44 px, libellé en `aria-label` et infobulle ; un point ambre discret quand une source
 * demande un coup d'œil. Il passe `?depuis=` (la page d'où l'on vient) pour que le Retour de l'outil y revienne ; l'adresse est remplacée
 * (même domaine).
 */
@Component({
  selector: 'app-admin-tool-link',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a [routerLink]="['/admin', tool().path]" [queryParams]="queryParams()" [queryParamsHandling]="active() ? 'preserve' : ''" [replaceUrl]="true" [attr.data-testid]="'tool-' + tool().path"
      [attr.aria-label]="(alert() ? tool().label + 'Alert' : tool().label) | translate" [title]="tool().label | translate"
      [attr.aria-current]="active() ? 'page' : null" [class.is-active]="active()"
      class="admin-tool relative shrink-0 inline-flex items-center justify-center size-11 rounded-lg transition-colors touch-manipulation">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 11a9 9 0 0 1 9 9"/><path d="M4 4a16 16 0 0 1 16 16"/><circle cx="5" cy="19" r="1"/>
      </svg>
      @if (alert()) {
        <span class="absolute top-2 right-2 size-2 rounded-full" style="background:var(--color-warn)" data-testid="tool-alert" aria-hidden="true"></span>
      }
    </a>
  `,
  styles: `
    .admin-tool { color: var(--text-muted); }
    .admin-tool:hover { color: var(--text-hi); }
    .admin-tool.is-active { color: var(--text-hi); background: var(--bg-inactive); }
  `,
})
export class AdminToolLinkComponent {
  readonly tool = input.required<AdminTool>();
  /** La page d'où l'on ouvre l'outil (`AdminSection.path`) ; `null` ou l'outil lui-même : pas de `?depuis=`. */
  readonly from = input<string | null>(null);
  /** L'outil est la page ouverte. */
  readonly active = input(false);
  /** Une source demande un coup d'œil. */
  readonly alert = input(false);

  protected readonly queryParams = computed(() => {
    const from = this.from();
    return from && from !== this.tool().path ? { depuis: from } : null;
  });
}
