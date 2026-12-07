import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ADMIN_DOMAINS, AdminDomainId, AdminSection, AdminSectionCounts, sectionCount } from '../../../domain/admin-navigation';

/**
 * Le rail fixe à gauche de l'admin sur PC : le logo (lien vers le jeu) et la loupe de recherche sur une ligne, puis les trois domaines avec leurs pages en retrait
 * dessous, la page ouverte marquée (fond et trait clair à gauche), et juste sous la liste (`<ng-content />`, collé à elle, pas poussé en bas) le pied de menu (navigateur, déconnexion). L'état technique se lit
 * aussi sur l'entrée « Système » : une pastille (verte, ou rouge avec le nombre d'alertes). Passer d'une page à une autre du même domaine
 * remplace l'adresse ; changer de domaine l'empile.
 */
@Component({
  selector: 'app-admin-rail',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="flex min-h-full flex-col gap-5 px-3 py-4" [attr.aria-label]="'admin.nav.label' | translate" data-testid="admin-rail">
      <div class="flex items-center justify-between gap-2 pl-3">
        <a routerLink="/" [title]="'admin.backToGame' | translate"
          class="font-extrabold uppercase text-base tracking-[0.14em]" style="font-family:var(--font-display);color:var(--text-hi)">
          IN<span class="brand-slash">//</span>SECONDS
        </a>
        <button type="button" (click)="searchRequested.emit()" data-testid="search-open"
          [attr.aria-label]="'admin.search.open' | translate" [title]="('admin.search.open' | translate) + ' (Ctrl K)'"
          class="admin-rail-link shrink-0 size-9 inline-flex items-center justify-center rounded-(--radius-button)" style="border:1px solid var(--border-neutral)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        </button>
      </div>
      <div class="flex flex-col">
        @for (domain of domains; track domain.id) {
          <div class="rail-group flex flex-col gap-1 py-3.5 first:pt-0" [attr.data-testid]="'rail-domain-' + domain.id">
            <p class="px-3 text-sm font-semibold" style="color:var(--text-hi)">{{ domain.label | translate }}</p>
            <div class="rail-items flex flex-col gap-0.5 ml-4">
              @for (section of domain.sections; track section.path) {
                <a [routerLink]="['/admin', section.path]" [replaceUrl]="domain.id === activeDomain()" [attr.data-testid]="'rail-' + section.path"
                  [attr.aria-current]="section.path === page() ? 'page' : null" [class.is-active]="section.path === page()"
                  class="admin-rail-link relative min-h-9 flex items-center gap-2 rounded-r-lg pl-3.5 pr-3 text-sm transition-colors">
                  <span class="truncate">{{ section.label | translate }}@if (countOf(section); as count) { · {{ count }}}</span>
                  @if (attention().includes(section.path)) {
                    <span class="size-2 shrink-0 rounded-full" style="background:var(--color-warn)" data-testid="section-alert" aria-hidden="true"></span>
                    <span class="sr-only">{{ 'admin.nav.attention' | translate }}</span>
                  }
                  @if (section.path === 'systeme' && systemAlerts() !== null) {
                    <span class="inline-flex items-center gap-1 text-sm leading-none tabular-nums" data-testid="rail-system-status"
                      [style.color]="systemAlerts()! > 0 ? 'var(--text-error)' : 'var(--color-success)'">
                      <span aria-hidden="true">●</span>
                      @if (systemAlerts()! > 0) { <span aria-hidden="true">{{ systemAlerts() }}</span> }
                      <span class="sr-only">{{ (systemAlerts()! > 0 ? 'admin.system.statusAlerts' : 'admin.system.statusOk') | translate: { count: systemAlerts() } }}</span>
                    </span>
                  }
                </a>
              }
            </div>
          </div>
        }
      </div>
      <div><ng-content /></div>
    </nav>
  `,
  styles: `
    .admin-rail-link { color: var(--text-muted); }
    .admin-rail-link:hover { color: var(--text-hi); }
    .admin-rail-link.is-active { color: var(--text-hi); font-weight: 600; background: var(--bg-inactive); }
    /* Les pages d'un domaine sous un filet vertical ; la page ouverte y pose un trait clair. */
    .rail-items { border-left: 1px solid var(--border-subtle); }
    .admin-rail-link.is-active::before { content: ''; position: absolute; left: -1px; top: 6px; bottom: 6px; width: 2px; border-radius: 2px; background: var(--text-hi); }
    .rail-group + .rail-group { border-top: 1px solid var(--border-subtle); }
  `,
})
export class AdminRailComponent {
  readonly activeDomain = input<AdminDomainId | null>(null);
  /** La page allumée (`AdminSection.path`). */
  readonly page = input<string | null>(null);
  readonly counts = input.required<AdminSectionCounts>();
  /** Le nombre d'alertes techniques, montré sur l'entrée « Système » ; `null` tant que l'état n'est pas lu. */
  readonly systemAlerts = input<number | null>(null);
  /** Les pages (`AdminSection.path`) qui demandent un coup d'œil : un point à côté du libellé. */
  readonly attention = input<readonly string[]>([]);
  /** Le champ de recherche globale est demandé. */
  readonly searchRequested = output<void>();
  protected readonly domains = ADMIN_DOMAINS;

  protected countOf(section: AdminSection): number | null {
    return sectionCount(section, this.counts());
  }
}
