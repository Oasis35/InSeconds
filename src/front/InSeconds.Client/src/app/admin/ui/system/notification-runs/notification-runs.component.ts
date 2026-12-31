import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LocalizedText, NotificationHistory, NotificationRun, lastDayRuns, localized, pluralForm, runTone } from '../../../domain/notification-runs';
import { JOB_ICON } from '../job-icon';

/**
 * La carte « Notifications » de la page Système : une ligne par passage des 24 dernières heures (ou des 7 jours, au clic), ses totaux au
 * dépliage (jamais qui a reçu quoi), le prochain passage et le lien « Relancer ». Les passages et ce qu'ils envoient viennent de l'API.
 */
@Component({
  selector: 'app-notification-runs',
  imports: [DatePipe, NgTemplateOutlet, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="tech-card" data-testid="tech-notifications">
      <h2 class="tech-title flex items-center justify-between">{{ 'admin.system.notifications.title' | translate }}
        <span data-testid="notification-window">{{ (week() ? 'admin.system.notifications.window7d' : 'admin.system.notifications.window24h') | translate }}</span>
      </h2>
      @if (failed()) {
        <p class="text-(--text-error)" data-testid="notifications-error">{{ 'admin.system.notifications.loadError' | translate }}</p>
      }
      @if (history(); as current) {
        <!-- La semaine est longue : le prochain passage y reste en tête. -->
        <ng-template #next>
          <p class="tech-row" data-testid="next-notification-run">
            <span class="tech-icon text-(--text-faint)" aria-hidden="true">·</span>
            <span class="tech-label">{{ 'admin.system.notifications.next' | translate }}</span>
            <span class="tech-value">{{ current.nextRunAt ? (current.nextRunAt | date: 'dd/MM HH:mm') : ('admin.system.notifications.noNext' | translate) }}</span>
          </p>
        </ng-template>
        <div class="flex flex-col">
          @if (week()) { <ng-container [ngTemplateOutlet]="next" /> }
          @for (run of runs(); track run.id) {
            @let icon = iconOf(run);
            @let open = opened() === run.id;
            <button type="button" class="run-row tech-row w-full text-left hover:opacity-80" (click)="opened.set(open ? null : run.id)" [attr.aria-expanded]="open"
              data-testid="notification-run">
              <span class="tech-icon" aria-hidden="true" [style.color]="icon.color">{{ icon.icon }}</span>
              <span class="tech-label" [style.color]="toneOf(run) === 'error' ? 'var(--text-error)' : null">
                {{ run.name ? nameOf(run.name) : ('admin.system.notifications.noPass' | translate) }}@if (run.manual) { · {{ 'admin.system.notifications.byHand' | translate }}}
              </span>
              <span class="sr-only">{{ 'admin.system.jobTone.' + toneOf(run) | translate }}</span>
              <span class="tech-value">{{ run.at | date: 'dd/MM HH:mm' }} · {{ run.totals ? run.totals.sent : (stateKey(run) | translate) }}
                <span aria-hidden="true">{{ open ? '▴' : '▾' }}</span></span>
            </button>
            @if (open) {
              <p class="pl-4.5 pb-0.5" data-testid="notification-detail">
                @if (run.totals; as totals) {
                  @for (kind of totals.kinds; track $index) {{{ kind.count }} {{ nameOf(kind.name) }} · }
                  {{ 'admin.system.notifications.removed.' + form(totals.removed) | translate: { count: totals.removed } }} ·
                  {{ 'admin.system.notifications.notSent.' + form(totals.failed) | translate: { count: totals.failed } }}
                } @else {
                  {{ (toneOf(run) === 'error' ? 'admin.system.notifications.failedDetail' : 'admin.system.notifications.running') | translate }}
                }
              </p>
            }
          } @empty {
            <p class="tech-row" data-testid="no-notification-run">
              <span class="tech-icon text-(--text-faint)" aria-hidden="true">·</span>
              <span class="tech-label">{{ 'admin.system.notifications.none' | translate }}</span>
            </p>
          }
          @if (!week()) { <ng-container [ngTemplateOutlet]="next" /> }
        </div>
        <div class="flex items-center justify-between mt-2">
          <button type="button" class="tap-link underline hover:text-(--text-hi)" (click)="week.set(!week())" data-testid="notification-window-toggle">
            {{ (week() ? 'admin.system.notifications.show24h' : 'admin.system.notifications.show7d') | translate }}
          </button>
          <button type="button" class="tap-link underline text-(--text-hi) hover:opacity-80" (click)="relaunch.emit()" data-testid="notification-relaunch">
            {{ 'admin.system.notifications.relaunch' | translate }}
          </button>
        </div>
      }
    </section>
  `,
  styleUrls: ['../tech-card.scss', './notification-runs.component.scss'],
})
export class NotificationRunsComponent {
  /** `null` tant que ce n'est pas lu. */
  readonly history = input<NotificationHistory | null>(null);
  readonly failed = input(false);
  /** L'instant de la lecture, d'où partent les 24 heures. */
  readonly now = input.required<Date>();
  readonly lang = input('fr');
  readonly relaunch = output();

  protected readonly week = signal(false);
  protected readonly opened = signal<string | null>(null);
  protected readonly runs = computed(() => {
    const runs = this.history()?.runs ?? [];
    return this.week() ? runs : lastDayRuns(runs, this.now());
  });
  protected readonly toneOf = runTone;

  protected iconOf(run: NotificationRun): { icon: string; color: string } {
    return JOB_ICON[runTone(run)];
  }

  protected stateKey(run: NotificationRun): string {
    return runTone(run) === 'error' ? 'admin.system.notifications.failed' : 'admin.system.notifications.running';
  }

  /** La forme d'un nombre : `one` ou `other`. */
  protected form(count: number): 'one' | 'other' {
    return pluralForm(count, this.lang());
  }

  protected nameOf(text: LocalizedText): string {
    return localized(text, this.lang());
  }
}
