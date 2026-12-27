import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { LiveStandings, waitingNames } from '../../domain/live-standings';
import { joinNames } from '../../domain/live-state';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';

/** La meilleure partie de chacun, à la fin d'une partie : son groupe cette semaine, ou tous les joueurs du jour. */
@Component({
  selector: 'app-live-standings',
  imports: [NgTemplateOutlet, TranslatePipe, PointsPipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-(--space-block) text-left' },
  template: `
    @if (standings().group; as group) {
      <section data-testid="live-group">
        <h2 class="slash-title -ml-1 truncate pl-1 text-xl font-bold text-(--text-hi)" style="font-family:var(--font-display)">{{ group.name }}</h2>
        <p class="pb-3 text-[15px] text-(--text-muted)">{{ 'live.standings.week' | translate }}</p>
        <ng-container [ngTemplateOutlet]="ranking" [ngTemplateOutletContext]="{ $implicit: group }" />
        @if (group.waiting.length) {
          <p class="break-words pt-2.5 pl-8 text-[15px] text-(--text-muted)" data-testid="live-not-yet">
            {{ (group.waiting.length > 1 ? 'live.standings.notYetMany' : 'live.standings.notYetOne') | translate: { names: waiting() } }}
          </p>
        }
      </section>
    }
    @if (standings().everyone; as everyone) {
      <section data-testid="live-everyone">
        <h2 class="slash-title text-xl font-bold text-(--text-hi)" style="font-family:var(--font-display)">{{ (everyone.today ? 'live.standings.today' : 'live.standings.lastDays') | translate }}</h2>
        <p class="pb-3 text-[15px] tabular-nums text-(--text-muted)">{{ 'live.standings.best' | translate: { n: everyone.players } }}</p>
        <ng-container [ngTemplateOutlet]="ranking" [ngTemplateOutletContext]="{ $implicit: everyone }" />
      </section>
    }

    <ng-template #ranking let-of>
      <ol class="flex flex-col gap-2.5 text-[15px]">
        @for (row of of.rows; track $index) {
          <ng-container [ngTemplateOutlet]="line" [ngTemplateOutletContext]="{ $implicit: row }" />
        }
        @if (of.own) {
          <ng-container [ngTemplateOutlet]="line" [ngTemplateOutletContext]="{ $implicit: of.own, apart: true }" />
        }
      </ol>
    </ng-template>

    <ng-template #line let-row let-apart="apart">
      <li class="flex items-center gap-2.5" [class]="apart ? 'border-t border-dashed border-(--border-neutral) pt-2.5' : ''" [attr.data-testid]="row.you ? 'live-standing-you' : 'live-standing-row'">
        <span class="min-w-5.5 shrink-0 text-right font-semibold tabular-nums text-(--text-muted)">{{ row.rank }}</span>
        <app-live-avatar [name]="row.pseudo" [you]="row.you" [friend]="row.friend" [filled]="true" [size]="36" />
        <b class="min-w-0 flex-1 truncate text-(--text-hi)">{{ row.you ? ('live.you' | translate) : row.pseudo }}</b>
        <b class="shrink-0 tabular-nums text-(--text-hi)">{{ row.score | appPoints }}</b>
      </li>
    </ng-template>
  `,
})
export class LiveStandingsComponent {
  private readonly translate = inject(TranslateService);

  readonly standings = input.required<LiveStandings>();

  protected readonly waiting = computed(() => {
    const { names, rest } = waitingNames(this.standings().group?.waiting ?? []);
    const all = rest ? [...names, this.translate.instant('live.standings.others', { n: rest }) as string] : names;
    return joinNames(all, this.translate.getCurrentLang() ?? 'fr');
  });
}
