import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { TomorrowReadiness } from '../../../domain/day-view';

const TONES: Record<TomorrowReadiness['kind'], string> = {
  ready: 'var(--color-success)',
  low: 'var(--color-warn)',
  insufficient: 'var(--color-fail)',
  retrying: 'var(--color-fail)',
};

/**
 * « Demain » : le défi de demain est-il prêt, et avec quelle marge (les morceaux tirables au-delà de ceux du défi). Marge faible ou pool
 * insuffisant : des liens vers À valider (en ajouter) et Morceaux (en réactiver). Rien tant que la lecture n'est pas faite.
 */
@Component({
  selector: 'app-tomorrow-readiness',
  imports: [DatePipe, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (readiness(); as r) {
      <section class="flex flex-col gap-2" [class]="compact() ? 'px-3 pt-3 pb-1' : 'rounded-xl p-4'" [style.background]="compact() ? null : 'var(--bg-surface)'" [style.border-top]="compact() ? '1px solid var(--border-subtle)' : null" data-testid="tomorrow-readiness" [attr.data-kind]="r.kind">
        <div class="flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold" style="color:var(--text-hi)">{{ 'admin.dashboard.tomorrow.title' | translate }}</h2>
          <span class="text-xs rounded-full px-2 py-0.5" [style.color]="tone(r.kind)" [style.border]="'1px solid ' + tone(r.kind)" data-testid="tomorrow-badge">
            {{ 'admin.dashboard.tomorrow.badge.' + r.kind | translate }}
          </span>
        </div>
        <p class="text-xs" style="color:var(--text-light)" data-testid="tomorrow-text">
          @switch (r.kind) {
            @case ('insufficient') { {{ 'admin.dashboard.tomorrow.insufficient' | translate: { count: r.eligibleCount, required: r.requiredCount } }} }
            @case ('retrying') {
              @if (r.retryAt) { {{ 'admin.dashboard.tomorrow.retryAt' | translate: { time: (r.retryAt | date: 'HH:mm') } }} }
              @else { {{ 'admin.dashboard.tomorrow.failed' | translate }} }
            }
            @default { {{ 'admin.dashboard.tomorrow.margin' | translate: { margin: r.margin, required: r.requiredCount } }} }
          }
        </p>
        @if (r.kind === 'low' || r.kind === 'insufficient') {
          <p class="flex flex-wrap gap-x-4 gap-y-1 text-xs" data-testid="tomorrow-actions">
            <a routerLink="/admin/a-valider" class="py-3 -my-2 underline underline-offset-2" style="color:var(--text-hi)" data-testid="tomorrow-link-candidates">{{ 'admin.dashboard.tomorrow.toCandidates' | translate }}</a>
            <a routerLink="/admin/catalogue" class="py-3 -my-2 underline underline-offset-2" style="color:var(--text-hi)" data-testid="tomorrow-link-pool">{{ 'admin.dashboard.tomorrow.toPool' | translate }}</a>
          </p>
        }
        @if (r.kind === 'retrying') {
          <a routerLink="/admin/systeme" class="text-xs py-3 -my-2 underline underline-offset-2 self-start" style="color:var(--text-hi)" data-testid="tomorrow-link-system">{{ 'admin.dashboard.tomorrow.toSystem' | translate }}</a>
        }
      </section>
    }
  `,
})
export class TomorrowReadinessComponent {
  readonly readiness = input.required<TomorrowReadiness | null>();
  /** Version du rail (PC) : sans fond ni coins, sous un filet, comme le pied technique qui la suit. */
  readonly compact = input(false);

  protected tone(kind: TomorrowReadiness['kind']): string {
    return TONES[kind];
  }
}
