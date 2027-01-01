import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ErrorReportingService } from '../../../core/errors/error-reporting.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { AccountLinkComponent } from '../../../core/shell/account-link/account-link.component';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { SkeletonComponent } from '../../../ui/skeleton/skeleton.component';
import { GrowDirective } from '../../../ui/motion/grow.directive';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { CountryNamePipe } from '../../../ui/format/country-name.pipe';
import { HomeLegalLineComponent } from '../../../ui/legal-line/home-legal-line.component';
import { EarProfileStore } from '../../data-access/ear-profile.store';
import { ProfilePeriod, favouriteStep, firstStepPercent, playersFavouriteStep } from '../../domain/ear-profile';
import { EarProfileChartComponent } from '../../ui/ear-profile-chart/ear-profile-chart.component';
import { StatRingComponent } from '../../ui/stat-ring/stat-ring.component';
import { StatusScreenComponent } from '../../ui/status-screen/status-screen.component';

const SEGMENTS = 14;
const PERIODS: readonly ProfilePeriod[] = ['8w', '6m', 'all'];

/**
 * Le profil d'oreille (`/history/daily/profil`) : sur 8 semaines, 6 mois ou depuis le début, sa moyenne et sa tendance avec la courbe face aux
 * joueurs (en grand, sans cadre), « Tes chiffres » en quatre ronds, « Quand tu trouves » (ses parts par palier, en ambre, face aux joueurs, en violet) et « Artiste
 * ou titre ? », puis « D'où viennent les artistes » (les pays qu'il reconnaît le mieux). Les comparaisons n'existent qu'au-dessus des seuils du serveur ; jamais un autre joueur nommé.
 */
@Component({
  selector: 'app-ear-profile-page',
  imports: [
    TranslatePipe, RouterLink, PointsPipe, SecondsPipe, CountryNamePipe, DecorBackgroundComponent, BrandComponent, AccountLinkComponent, HomeLegalLineComponent,
    EarProfileChartComponent, StatusScreenComponent, StatRingComponent, SkeletonComponent, GrowDirective,
  ],
  providers: [EarProfileStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ear-profile.page.html',
})
export class EarProfilePage {
  protected readonly store = inject(EarProfileStore);
  protected readonly language = inject(LanguageService);
  protected readonly errorReporting = inject(ErrorReportingService);
  protected readonly periods = PERIODS;

  protected readonly favourite = computed(() => favouriteStep(this.store.profile()?.steps ?? []));
  protected readonly playersFavourite = computed(() => playersFavouriteStep(this.store.profile()?.steps ?? []));

  protected readonly firstStepPercent = computed(() => {
    const profile = this.store.profile();
    return profile ? firstStepPercent(profile) : 0;
  });

  /** Le meilleur score sur le maximum d'un défi ; `null` (un simple chiffre) sans maximum connu, ou s'il date d'un barème plus généreux. */
  protected readonly bestRatio = computed(() => {
    const max = this.store.maxScore();
    const best = this.store.profile()?.bestScore ?? 0;
    return max && best <= max ? best / max : null;
  });

  /** Les colonnes de « Quand tu trouves », la dernière pour « rien trouvé » ; hauteurs relatives à la plus haute des deux séries. */
  protected readonly bars = computed(() => {
    const profile = this.store.profile();
    if (!profile) return [];
    const columns = [
      ...profile.steps.map(s => ({ seconds: s.seconds as number | null, mine: s.percent, players: s.playersPercent })),
      { seconds: null, mine: profile.notFoundPercent ?? 0, players: profile.playersNotFoundPercent },
    ];
    const max = Math.max(1, ...columns.flatMap(c => [c.mine, c.players ?? 0]));
    return columns.map(c => ({ ...c, mineHeight: Math.round((c.mine / max) * 108), playersHeight: c.players === null ? 0 : Math.round((c.players / max) * 108) }));
  });

  /** Une part en pourcentage sur quatorze segments. */
  protected segments(percent: number): readonly boolean[] {
    const lit = Math.round((percent / 100) * SEGMENTS);
    return Array.from({ length: SEGMENTS }, (_, i) => i < lit);
  }

  protected readonly trend = computed(() => {
    const value = this.store.profile()?.trendPercent ?? 0;
    return `${value > 0 ? '+' : ''}${value}`;
  });

  constructor() {
    void this.store.load('8w');
    void this.store.loadMaxScore();
  }

  protected select(period: ProfilePeriod): void {
    if (period !== this.store.period()) void this.store.load(period);
  }

  protected retry(): void {
    void this.store.load(this.store.period());
  }
}
