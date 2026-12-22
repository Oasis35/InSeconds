import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminDomain, AdminSection, AdminSectionCounts, sectionCount } from '../../../domain/admin-navigation';

/**
 * Le contrôle segmenté sous l'en-tête (téléphone) : les pages du domaine ouvert, posé une seule fois par la coque. On reste dans le
 * domaine : l'adresse est remplacée, le bouton Retour ne rejoue pas chaque segment visité. Une page qui demande un coup d'œil
 * (les Sources du sas) porte un point.
 */
@Component({
  selector: 'app-admin-segments',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-2' },
  template: `
    <nav class="flex min-w-0 flex-1 gap-1 rounded-xl p-1" style="background:var(--bg-surface)" [attr.aria-label]="domain().label | translate" data-testid="admin-segments">
      @for (section of domain().sections; track section.path) {
        <a [routerLink]="['/admin', section.path]" [replaceUrl]="true" [attr.data-testid]="'segment-' + section.path"
          [attr.aria-current]="section.path === page() ? 'page' : null" [class.is-active]="section.path === page()"
          class="admin-segment relative flex-auto min-w-0 min-h-11 inline-flex items-center justify-center rounded-lg px-1.5 text-sm font-medium transition-colors touch-manipulation">
          <span class="truncate">{{ section.label | translate }}@if (countOf(section); as count) { · {{ count }}}</span>
          @if (attention().includes(section.path)) {
            <span class="absolute top-2 right-1.5 size-2 rounded-full" style="background:var(--color-warn)" data-testid="section-alert" aria-hidden="true"></span>
            <span class="sr-only">{{ 'admin.nav.attention' | translate }}</span>
          }
        </a>
      }
    </nav>
  `,
  styles: `
    .admin-segment { color: var(--text-muted); }
    .admin-segment.is-active { color: var(--text-hi); background: var(--bg-inactive); }
  `,
})
export class AdminSegmentsComponent {
  readonly domain = input.required<AdminDomain>();
  /** La page allumée dans ce domaine (`AdminSection.path`). */
  readonly page = input<string | null>(null);
  readonly counts = input.required<AdminSectionCounts>();
  /** Les pages (`AdminSection.path`) qui demandent un coup d'œil : un point à côté du libellé. */
  readonly attention = input<readonly string[]>([]);

  protected countOf(section: AdminSection): number | null {
    return sectionCount(section, this.counts());
  }
}
