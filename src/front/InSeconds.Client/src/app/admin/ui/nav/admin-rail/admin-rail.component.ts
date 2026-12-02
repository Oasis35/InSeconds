import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ADMIN_DOMAINS, AdminDomainId, AdminSection, AdminSectionCounts, sectionCount } from '../../../domain/admin-navigation';

/**
 * Le rail fixe à gauche de l'admin sur PC : le logo (lien vers le jeu), les trois domaines avec leurs pages dessous, la page ouverte en
 * surbrillance, et en bas (`<ng-content />`) le court résumé technique. Passer d'une page à une autre du même domaine remplace
 * l'adresse ; changer de domaine l'empile.
 */
@Component({
  selector: 'app-admin-rail',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="flex min-h-full flex-col gap-5 px-3 py-4" [attr.aria-label]="'admin.nav.label' | translate" data-testid="admin-rail">
      <a routerLink="/" [title]="'admin.backToGame' | translate"
        class="px-3 font-extrabold uppercase text-base tracking-[0.14em]" style="font-family:var(--font-display);color:var(--text-hi)">
        IN<span class="brand-slash">//</span>SECONDS
      </a>
      <button type="button" (click)="searchRequested.emit()" data-testid="search-open"
        class="admin-rail-link min-h-9 flex items-center justify-between gap-2 rounded-lg px-3 text-sm font-medium" style="border:1px solid var(--border-neutral)">
        <span>{{ 'admin.search.open' | translate }}</span><kbd class="text-xs" style="color:var(--text-faint)">Ctrl K</kbd>
      </button>
      @for (domain of domains; track domain.id) {
        <div class="flex flex-col gap-0.5" [attr.data-testid]="'rail-domain-' + domain.id">
          <p class="px-3 pb-1 text-xs font-semibold" style="color:var(--text-faint)">{{ domain.label | translate }}</p>
          @for (section of domain.sections; track section.path) {
            <a [routerLink]="['/admin', section.path]" [replaceUrl]="domain.id === activeDomain()" [attr.data-testid]="'rail-' + section.path"
              [attr.aria-current]="section.path === page() ? 'page' : null" [class.is-active]="section.path === page()"
              class="admin-rail-link min-h-9 inline-flex items-center rounded-lg px-3 text-sm font-medium transition-colors">
              <span class="truncate">{{ section.label | translate }}@if (countOf(section); as count) { · {{ count }}}</span>
            </a>
          }
        </div>
      }
      <div class="mt-auto"><ng-content /></div>
    </nav>
  `,
  styles: `
    .admin-rail-link { color: var(--text-muted); }
    .admin-rail-link:hover { color: var(--text-hi); }
    .admin-rail-link.is-active { color: var(--text-hi); background: var(--bg-inactive); }
  `,
})
export class AdminRailComponent {
  readonly activeDomain = input<AdminDomainId | null>(null);
  /** La page allumée (`AdminSection.path`). */
  readonly page = input<string | null>(null);
  readonly counts = input.required<AdminSectionCounts>();
  /** Le champ de recherche globale est demandé. */
  readonly searchRequested = output<void>();
  protected readonly domains = ADMIN_DOMAINS;

  protected countOf(section: AdminSection): number | null {
    return sectionCount(section, this.counts());
  }
}
