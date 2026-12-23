import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminDomain, AdminSection, AdminSectionCounts, sectionCount } from '../../../domain/admin-navigation';

/**
 * Le contrôle segmenté sous l'en-tête (téléphone) : les pages du domaine ouvert, posé une seule fois par la coque. On reste dans le
 * domaine : l'adresse est remplacée, le bouton Retour ne rejoue pas chaque segment visité. Une page qui demande un coup d'œil
 * (les Sources du sas) porte un point. Les libellés ne sont jamais coupés : si les pages ne tiennent pas en largeur (320 px),
 * la barre défile à l'horizontale et la page ouverte est ramenée dans la vue.
 */
@Component({
  selector: 'app-admin-segments',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-2' },
  template: `
    <nav class="admin-segments flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-xl p-1 bg-(--bg-surface)" [attr.aria-label]="domain().label | translate" data-testid="admin-segments">
      @for (section of domain().sections; track section.path) {
        <a [routerLink]="['/admin', section.path]" [replaceUrl]="true" [attr.data-testid]="'segment-' + section.path"
          [attr.aria-current]="section.path === page() ? 'page' : null" [class.is-active]="section.path === page()"
          class="admin-segment relative flex-auto shrink-0 min-h-11 inline-flex items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors touch-manipulation">
          <span class="whitespace-nowrap">{{ section.label | translate }}@if (countOf(section); as count) { · {{ count }}}</span>
          @if (attention().includes(section.path)) {
            <span class="absolute top-2 right-1.5 size-2 rounded-full bg-(--color-warn)" data-testid="section-alert" aria-hidden="true"></span>
            <span class="sr-only">{{ 'admin.nav.attention' | translate }}</span>
          }
        </a>
      }
    </nav>
  `,
  styles: `
    .admin-segments { scrollbar-width: none; }
    .admin-segments::-webkit-scrollbar { display: none; }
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

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // La page ouverte reste dans la vue quand la barre défile (jamais de saut vertical : `block: 'nearest'`).
    afterRenderEffect(() => {
      this.page();
      host.querySelector('[aria-current="page"]')?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    });
  }

  protected countOf(section: AdminSection): number | null {
    return sectionCount(section, this.counts());
  }
}
