import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { TrackRoundStore } from '../../../gameplay/data-access/track-round.store';
import { RoundSubmission } from '../../../gameplay/domain/track-round';
import { TrackRoundComponent } from '../../../gameplay/feature/track-round/track-round.component';
import { HintBarComponent } from '../../../gameplay/ui/hint-bar/hint-bar.component';
import { RoundNextComponent } from '../../../gameplay/ui/round-next/round-next.component';
import { RoundScoreComponent } from '../../../gameplay/ui/round-score/round-score.component';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { formatOrdinal } from '../../../ui/format/ordinal';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { LiveStore } from '../../data-access/live.store';
import { LiveArrivalsComponent } from '../../ui/live-arrivals/live-arrivals.component';
import { LiveBadgeComponent } from '../../ui/live-badge/live-badge.component';
import { LiveBoardComponent } from '../../ui/live-board/live-board.component';
import { LiveClockComponent } from '../../ui/live-clock/live-clock.component';
import { LiveFeedComponent } from '../../ui/live-feed/live-feed.component';
import { LiveFoundLineComponent } from '../../ui/live-found-line/live-found-line.component';
import { LiveHeaderComponent } from '../../ui/live-header/live-header.component';
import { LiveTripEndComponent } from '../../ui/live-trip-end/live-trip-end.component';
import { LiveReactionsComponent } from '../../ui/live-reactions/live-reactions.component';
import { LiveRidersComponent } from '../../ui/live-riders/live-riders.component';
import { LiveRosterComponent } from '../../ui/live-roster/live-roster.component';
import { LiveStandingsComponent } from '../../ui/live-standings/live-standings.component';
import { LiveVoteComponent } from '../../ui/live-vote/live-vote.component';
import { LiveRankingComponent } from '../../ui/live-ranking/live-ranking.component';

/**
 * Le live (`/live`, testeurs) : monter, attendre le prochain départ, jouer les mêmes morceaux que les autres au même moment, chacun pour soi. La manche est
 * celle du défi du jour, indices compris, sans seconde tentative ; le temps écoulé envoie la saisie telle quelle.
 */
@Component({
  selector: 'app-live-page',
  imports: [
    NgTemplateOutlet, TranslatePipe, RouterLink, PointsPipe, SecondsPipe, BrandComponent, ButtonComponent, DecorBackgroundComponent, TrackRoundComponent, RoundScoreComponent, RoundNextComponent, HintBarComponent,
    LiveBadgeComponent, LiveClockComponent, LiveHeaderComponent, LiveRankingComponent, LiveRidersComponent, LiveReactionsComponent, LiveTripEndComponent, LiveVoteComponent,
    LiveArrivalsComponent, LiveBoardComponent, LiveFeedComponent, LiveFoundLineComponent, LiveRosterComponent, LiveStandingsComponent,
  ],
  providers: [LiveStore, TrackRoundStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './live.page.html',
})
export class LivePage {
  protected readonly store = inject(LiveStore);
  protected readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  /** Sur ordinateur, trois colonnes ; sur téléphone, tout sous le jeu. Une seule mise en page est rendue. */
  protected readonly wide = inject(WIDE_SCREEN);

  /** Le temps avant le prochain départ : le compte à rebours, sinon la fin du morceau en cours ; `null` train à l'arrêt. */
  protected readonly nextDeparture = computed(() => this.store.nextIn() ?? (this.store.isPlaying() ? this.store.remaining() : null));
  protected readonly nextTotal = computed(() => (this.store.isPlaying() ? this.store.trackSeconds() : this.store.pauseSeconds()));

  constructor() {
    const chrome = inject(ShellChromeStore);
    // La barre du bas disparaît une fois à bord.
    effect(() => chrome.setImmersive(['waiting', 'round'].includes(this.store.screen())));
    inject(DestroyRef).onDestroy(() => chrome.setImmersive(false));
  }

  /** « En direct » sur tous les écrans du mode, pas sur ceux qui disent qu'on n'y a pas accès. */
  protected readonly onAir = computed(() => ['board', 'waiting', 'round', 'ended'].includes(this.store.screen()));

  /** « 2e » : sa place sur le morceau fini pour tous. */
  protected readonly place = computed(() => { const s = this.store.standing(); return s ? formatOrdinal(s.rank, this.language.current()) : null; });

  /** Un classement à montrer en fin de partie ; sans lui, la page dit avec qui elle s'est jouée. */
  protected readonly hasStandings = computed(() => { const s = this.store.standings(); return !!s && (s.group !== null || s.everyone !== null); });

  protected readonly ceil = Math.ceil;

  protected onAnswered(submission: RoundSubmission): void {
    void this.store.submit(submission);
  }

  protected leave(): void {
    void this.store.leave();
    void this.router.navigateByUrl('/');
  }
}
