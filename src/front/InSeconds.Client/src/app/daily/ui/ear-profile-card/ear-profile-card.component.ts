import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { EarProfile, favouriteStep, firstStepPercent } from '../../domain/ear-profile';
import { EarProfileChartComponent } from '../ear-profile-chart/ear-profile-chart.component';
import { StatRingComponent } from '../stat-ring/stat-ring.component';

/**
 * La carte « Ton profil d'oreille » de l'historique : sa moyenne des 8 dernières semaines et sa tendance, la courbe face aux joueurs, puis trois
 * ronds (meilleure série, trouvés au premier palier, palier le plus fréquent). Toute la carte mène à la page du profil.
 */
@Component({
  selector: 'app-ear-profile-card',
  imports: [RouterLink, TranslatePipe, PointsPipe, SecondsPipe, EarProfileChartComponent, StatRingComponent, BlockTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/history/daily/profil" class="flex flex-col gap-(--space-inner) touch-manipulation" data-testid="ear-profile-card">
      <span class="flex items-center gap-3.5">
        <app-block-tile [top]="'daily.profile.tile' | translate" [value]="'daily.profile.days' | translate: { count: profile().bestStreak }" />
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-lg min-[400px]:text-xl font-extrabold leading-tight" style="font-family:var(--font-display);color:var(--text-hi)">{{ 'daily.profile.title' | translate }}</span>
          <span class="text-sm text-(--text-muted)">{{ (profile().gamesPlayed === 1 ? 'daily.profile.gamesInWeeks.one' : 'daily.profile.gamesInWeeks.other') | translate: { count: profile().gamesPlayed } }}</span>
        </span>
        <span class="shrink-0 text-[15px] font-bold text-(--text-light)">{{ 'common.seeAll' | translate }} <span aria-hidden="true">›</span></span>
      </span>
      <span class="flex items-end gap-3.5">
        <span class="flex flex-col gap-0.5 shrink-0">
          <span class="text-xs text-(--text-muted)">{{ 'daily.profile.averageEightWeeks' | translate }}</span>
          <span class="text-4xl font-extrabold leading-none tabular-nums" style="font-family:var(--font-score);color:var(--color-accent-3)" data-testid="ear-profile-card-average">{{ profile().averageScore | appPoints }}</span>
          @if (profile().trendPercent !== null) {
            <span class="text-xs font-semibold text-(--color-accent-3)" data-testid="ear-profile-card-trend">{{ 'daily.profile.trend' | translate: { value: trend() } }}</span>
          }
        </span>
        <app-ear-profile-chart class="flex-1 min-w-0" [points]="profile().points" [height]="64" [lang]="lang()" />
      </span>
      <span class="grid grid-cols-3 gap-x-3 min-[375px]:gap-x-[18px] pt-1.5">
        <app-stat-ring [value]="'daily.profile.days' | translate: { count: profile().bestStreak }" [label]="'daily.profile.bestStreak' | translate" />
        <app-stat-ring data-testid="ear-profile-card-first-step" [value]="profile().firstStepFound"
          [label]="'daily.profile.foundAt' | translate: { seconds: (profile().firstStepSeconds | appSeconds) }"
          [sub]="'daily.profile.percent' | translate: { value: firstStepPercent() }" [ratio]="firstStepPercent() / 100" />
        <app-stat-ring [value]="favourite() === null ? '-' : (favourite()! | appSeconds)" [label]="'daily.profile.favouriteStep' | translate" />
      </span>
    </a>
  `,
})
export class EarProfileCardComponent {
  readonly profile = input.required<EarProfile>();
  readonly lang = input<'fr' | 'en'>('fr');

  protected readonly favourite = computed(() => favouriteStep(this.profile().steps));
  protected readonly firstStepPercent = computed(() => firstStepPercent(this.profile()));

  /** « +12 % » ou « -3 % ». */
  protected readonly trend = computed(() => {
    const value = this.profile().trendPercent ?? 0;
    return `${value > 0 ? '+' : ''}${value}`;
  });
}
