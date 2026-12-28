import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { LanguageService } from '../../../core/i18n/language.service';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { SessionStore } from '../../../core/session/session.store';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { ChallengesStore } from '../../data-access/challenges.store';
import { DashboardStore } from '../../data-access/dashboard.store';
import { TodayRepairStore } from '../../data-access/today-repair.store';
import { ChallengeTrackStats, monthOf } from '../../domain/challenge';
import { parseDay, shiftDay, todayUtc } from '../../domain/dashboard';
import { isFrozenDay, kpisFromPhoto, tracksInChallengeOrder } from '../../domain/day-view';
import { RepairAction, trackLabel } from '../../domain/today-repair';
import { ChallengePlayerChipsComponent } from '../../ui/challenges/challenge-player-chips/challenge-player-chips.component';
import { ChallengeScoreChartComponent } from '../../ui/challenges/challenge-score-chart/challenge-score-chart.component';
import { ChallengeTrackStatsComponent } from '../../ui/challenges/challenge-track-stats/challenge-track-stats.component';
import { DashboardActivityComponent } from '../../ui/dashboard/dashboard-activity/dashboard-activity.component';
import { DayActionsMenuComponent } from '../../ui/dashboard/day-actions-menu/day-actions-menu.component';
import { DashboardDayNavComponent } from '../../ui/dashboard/dashboard-day-nav/dashboard-day-nav.component';
import { DashboardKpisComponent } from '../../ui/dashboard/dashboard-kpis/dashboard-kpis.component';
import { DayPlayersComponent } from '../../ui/dashboard/day-players/day-players.component';
import { TrackChartDialog } from './track-chart/track-chart.dialog';

const NOT_FOUND = 'common.not_found';
/** Les morceaux d'une confirmation se listent un par ligne (le corps de la confirmation garde les sauts de ligne). */
const NEW_LINE = String.fromCodePoint(10);
const CHART_DIALOG_MAX_WIDTH = '22.5rem';

/**
 * `/admin/dashboard` (page « Jour » de Pilotage) : tout ce qu'on regarde dans la journée, sans changer de page.
 * - La carte du jour : ‹ jour › (« Aujourd'hui · en direct ») et le menu « ⋯ » des recalculs, les joueurs du jour tous modes et une ligne par mode
 *   (qui mène à sa page), puis le Défi : trois tuiles (ont fini, nouveaux joueurs, score
 *   médian) et leur détail, déplié d'office sur PC : l'entonnoir des parties, les comptes créés, les arrivés, les habitués et les nouveaux, et
 *   d'où viennent les chiffres (figés à une date, ou en direct). Les chiffres d'un jour figé (la veille et avant) sont ceux de sa photo.
 * - Le détail du défi du jour : sur PC, une colonne à droite (la répartition des scores, les joueurs du jour, puis les morceaux du plus dur
 *   au plus facile) ; sur téléphone, dans la carte (les joueurs, puis les morceaux, repliés ; pas de répartition).
 * - L'activité des 30 derniers jours (graphique de `ui/charts` ; un clic sur une barre change de jour). « Demain » est dans le rail de Système.
 *   Les totaux des joueurs sont dans Audience, le tableau des défis du mois dans Défi (Jeux) (un toucher sur une ligne y ouvre ce jour).
 * Le jour affiché vit dans l'adresse (`?jour=2026-11-03`, absent pour aujourd'hui) : en changer empile l'adresse, Retour revient au jour d'avant.
 */
@Component({
  selector: 'app-admin-dashboard-page',
  imports: [
    NgTemplateOutlet, TranslatePipe, AdminLoadErrorComponent, DashboardDayNavComponent, DashboardKpisComponent, DashboardActivityComponent,
    ChallengePlayerChipsComponent, ChallengeScoreChartComponent, ChallengeTrackStatsComponent, DayActionsMenuComponent, DayPlayersComponent,
  ],
  providers: [DashboardStore, ChallengesStore, TodayRepairStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.day' | translate }}</h1>
    <ng-template #tracks let-list>
      <!-- Le détail du défi : voir tracksOpen pour l'état d'office. -->
      <button type="button" (click)="tracksOpen.set(!tracksOpen())" [attr.aria-expanded]="tracksOpen()"
        class="self-start py-2 -my-2 text-xs hover:text-(--text-hi) text-(--text-muted)" data-testid="day-tracks-toggle">
        {{ 'admin.dashboard.dayTracks' | translate }} <span aria-hidden="true">{{ tracksOpen() ? '▴' : '▾' }}</span>
      </button>
      @if (tracksOpen()) {
        <div class="flex flex-col gap-2" data-testid="day-tracks">
          @for (t of tracksInChallengeOrder(list); track t.track.position) {
            <app-challenge-track-stats [ranked]="t" (showChart)="openChart($event)" />
          }
        </div>
      }
    </ng-template>

    <ng-template #players let-c>
      @if (c.players.length > 0) {
        <div data-testid="day-players">
          <app-challenge-player-chips [players]="c.players" [youId]="youId()"
            [highlightedId]="challenges.highlightedPlayerId()" [copiedId]="challenges.copiedPlayerId()"
            (playerSelected)="challenges.toggleHighlight($event)" (playerCopied)="challenges.copyPlayerId($event)" />
        </div>
      }
    </ng-template>

    <section class="w-full max-w-2xl lg:max-w-none grid gap-4 lg:grid-cols-2 lg:items-start" data-testid="admin-dashboard-page">
      @if (store.error(); as error) {
        <app-admin-load-error class="lg:col-span-2" [messageKey]="errorMessageKey(error.code)" [traceId]="error.traceId" (retry)="store.load(store.selectedDay() ?? undefined)" />
      }

      @if (store.dashboard(); as dashboard) {
        <div class="flex flex-col gap-4 min-w-0">
          <!-- relative z-10 : le menu « ⋯ » déborde de la carte quand elle est courte (jour sans défi) ; la carte d'activité, dessous, ne doit pas le recouvrir. -->
          <div class="relative z-10 rounded-xl p-4 flex flex-col gap-3 bg-(--bg-surface)" data-testid="day-card">
            <div class="flex items-start gap-2">
              <app-dashboard-day-nav class="flex-1 min-w-0"
                [day]="store.selectedDay()" [locale]="locale()" [isToday]="store.isSelectedDayToday()"
                [canGoToPrevious]="store.canGoToPreviousDay()" [canGoToNext]="store.canGoToNextDay()"
                (previous)="go(-1)" (next)="go(1)" (daySelected)="goTo($event)" />
              <app-day-actions-menu
                [canRecompute]="dayChallenge()?.canRecompute ?? false" [recomputing]="recomputing()" [recomputingAll]="challenges.recomputingAll()"
                [repair]="repairForMenu()" [repairBusy]="repairs.busy()"
                (recompute)="recompute()" (recomputeAll)="recomputeAll()"
                (repairRequested)="requestRepair($event)" (replaceRequested)="requestReplace($event)" />
            </div>
            @if (recomputeErrorKey(); as key) {
              <p role="alert" class="text-xs text-(--text-error)" data-testid="recompute-error">{{ key | translate }}</p>
            }
            @if (repairErrorKey(); as key) {
              <p role="alert" class="text-xs text-(--text-error)" data-testid="repair-error">{{ key | translate }}</p>
            }
            @if (recomputeAllErrorKey(); as key) {
              <p role="alert" class="text-xs text-(--text-error)" data-testid="recompute-all-error">{{ key | translate }}</p>
            }
            @if (challenges.recomputeAllResult(); as result) {
              <p role="status" class="text-xs" data-testid="recompute-all-result" [style.color]="result.failed.length > 0 ? 'var(--text-error)' : 'var(--text-muted)'">
                {{ doneKey(result.recomputed) | translate: { count: result.recomputed, failed: result.failed.length } }}
                @if (result.failed.length > 0) {
                  <span data-testid="recompute-all-failed-days">{{ 'admin.challenges.recomputeAllFailedDays' | translate: { days: result.failed.join(', ') } }}</span>
                }
              </p>
            }
            <app-day-players [day]="dashboard.dayPlayers" [date]="store.selectedDay()" [lang]="locale()" data-testid="day-all-modes" />
            <h2 class="pt-3 text-sm font-semibold text-(--text-hi)" style="border-top:1px solid var(--border-medium)">{{ 'admin.dashboard.daily' | translate }}</h2>
            @if (photoPending()) {
              <p class="text-sm text-center text-(--text-muted)" data-testid="day-photo-loading">{{ 'admin.dashboard.loading' | translate }}</p>
            } @else {
              <app-dashboard-kpis class="flex flex-col gap-3" [kpis]="kpisView()" [openByDefault]="wide()"
                [frozen]="dayChallenge()?.computedAt != null" [computedAt]="dayChallenge()?.computedAt ?? null" />
            }

            <!-- Téléphone : les joueurs puis les morceaux du jour dans la carte (sur PC, dans la colonne de droite). -->
            @if (!wide()) {
              @if (dayChallenge(); as c) {
                <div class="pt-3 flex flex-col gap-3" style="border-top:1px solid var(--border-medium)">
                  <ng-container *ngTemplateOutlet="players; context: { $implicit: c }" />
                  <ng-container *ngTemplateOutlet="tracks; context: { $implicit: c.tracks }" />
                </div>
              }
            }
          </div>

          <app-dashboard-activity
            [activity]="dashboard.activity" [selectedDay]="store.selectedDay()" [total]="store.totalPlayers()"
            [peak]="store.maxDailyPlayers()" (daySelected)="goTo($event)" />
        </div>

        @if (wide()) {
          @if (dayChallenge(); as c) {
            <!-- PC : la répartition des scores, les joueurs, puis les morceaux. -->
            <div class="rounded-xl p-4 flex flex-col gap-3 min-w-0 bg-(--bg-surface)" data-testid="day-detail">
              <app-challenge-score-chart [challenge]="c" [ruled]="false" />
              <ng-container *ngTemplateOutlet="players; context: { $implicit: c }" />
              <div class="pt-3 flex flex-col gap-3" style="border-top:1px solid var(--border-medium)">
                <ng-container *ngTemplateOutlet="tracks; context: { $implicit: c.tracks }" />
              </div>
            </div>
          }
        }
      } @else if (store.isPending()) {
        <div class="rounded-xl p-5 flex items-center justify-center h-24 bg-(--bg-surface)">
          <p class="text-sm text-(--text-muted)">{{ 'admin.dashboard.loading' | translate }}</p>
        </div>
      }
    </section>
  `,
})
export class DashboardPage {
  protected readonly store = inject(DashboardStore);
  /** Les stats des 30 derniers défis : les joueurs et les morceaux du jour affiché. */
  protected readonly challenges = inject(ChallengesStore);
  protected readonly errorMessageKey = errorMessageKey;
  protected readonly wide = inject(WIDE_SCREEN);
  private readonly language = inject(LanguageService);
  private readonly session = inject(SessionStore);
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  protected readonly repairs = inject(TodayRepairStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly tracksInChallengeOrder = tracksInChallengeOrder;
  private readonly params = toSignal(this.route.queryParamMap);

  protected readonly locale = computed(() => this.language.current());
  protected readonly youId = computed(() => this.session.player()?.id ?? null);
  /**
   * Le détail du défi est déplié d'office sur PC, replié sur téléphone, sauf pour le défi du jour : replié tant que l'admin connecté ne l'a pas
   * fini (pour ne pas lui montrer les morceaux), déplié dès qu'il l'a fini. Un clic garde le choix jusqu'au prochain changement de mise en page,
   * de jour ou de partie.
   */
  protected readonly tracksOpen = linkedSignal(() => {
    if (this.store.isSelectedDayToday()) return this.todayFinishedByYou();
    return this.wide();
  });
  /** L'admin connecté a fini la partie du défi du jour (statut `Completed` parmi les joueurs du jour) ; sans joueur lié ou sans partie : non. */
  private readonly todayFinishedByYou = computed(() => {
    const id = this.youId();
    return id !== null && (this.dayChallenge()?.players.some(p => p.playerId === id && p.status === 'Completed') ?? false);
  });
  /** Le défi du jour affiché, s'il est parmi les 30 derniers (ses joueurs et ses morceaux) ; sinon rien. */
  protected readonly dayChallenge = computed(() => this.challenges.stats().find(c => c.date === this.store.selectedDay()) ?? null);

  /** Un jour figé se lit dans sa photo : tant qu'elle n'est pas arrivée, les chiffres du direct ne s'affichent pas (ils pourraient différer). */
  protected readonly photoPending = computed(() => {
    const day = this.store.selectedDay();
    if (day === null || this.store.dashboard()?.kpis == null || this.dayChallenge() !== null || !isFrozenDay(day, new Date())) return false;
    return !this.challenges.error() && (!this.challenges.isFulfilled() || this.challenges.loadingMonth() !== null);
  });
  /** Les chiffres du jour : ceux de la photo figée pour un jour figé, sinon ceux du direct. */
  protected readonly kpisView = computed(() => {
    const kpis = this.store.dashboard()?.kpis ?? null;
    return kpis === null ? null : kpisFromPhoto(kpis, this.dayChallenge());
  });
  protected readonly recomputing = computed(() => {
    const day = this.store.selectedDay();
    return day !== null && this.challenges.recomputingDays().includes(day);
  });
  /** La clé i18n de l'échec du dernier recalcul du jour affiché : la table commune, sauf un 404 (« plus de défi ce jour-là »). */
  protected readonly recomputeErrorKey = computed(() => {
    const day = this.store.selectedDay();
    const error = day === null ? undefined : this.challenges.recomputeErrors()[day];
    if (!error) return null;
    return error.code === NOT_FOUND ? 'admin.challenges.recomputeNotFound' : errorMessageKey(error.code);
  });

  /** L'état du défi du jour pour le menu : seulement quand le jour affiché est aujourd'hui (jamais un jour passé, piège 18). */
  protected readonly repairForMenu = computed(() => (this.store.isSelectedDayToday() ? this.repairs.repair() : null));
  /** La clé i18n de l'échec de la dernière réparation du défi du jour (la table commune des codes `daily.*`). */
  protected readonly repairErrorKey = computed(() => {
    const error = this.repairs.error();
    return error ? errorMessageKey(error.code) : null;
  });

  /** La clé i18n de l'échec du dernier « tout recalculer » (la table commune, dont `admin.recompute_in_progress`). */
  protected readonly recomputeAllErrorKey = computed(() => {
    const error = this.challenges.recomputeAllError();
    return error ? errorMessageKey(error.code) : null;
  });

  constructor() {
    const day = parseDay(this.route.snapshot.queryParamMap.get('jour'));
    // L'adresse → le jour affiché : Retour et Avancer rejouent les jours visités (un changement de jour empile l'adresse). La première
    // valeur est celle de l'ouverture (lue par `load`) ; seul un changement d'adresse relit.
    let seen: string | null | undefined;
    effect(() => {
      const params = this.params();
      if (!params) return;
      const raw = params.get('jour');
      const first = seen === undefined;
      const changed = raw !== seen;
      seen = raw;
      if (first || !changed) return;
      const wanted = parseDay(raw) ?? todayUtc(new Date());
      untracked(() => void this.store.selectDay(wanted));
    });
    // Le jour affiché → adresse, quand elle ne le dit pas déjà (jour par défaut de l'API, adresse invalide) : sans empiler.
    effect(() => {
      const selected = this.store.selectedDay();
      if (selected === null) return;
      const current = untracked(() => parseDay(this.params()?.get('jour')) ?? todayUtc(new Date()));
      if (current !== selected) untracked(() => void this.navigateTo(selected, true));
    });
    // Le mois du jour affiché est lu à la demande : un jour de plus de 30 défis a ses joueurs et ses morceaux après un instant.
    effect(() => {
      const selected = this.store.selectedDay();
      if (selected === null) return;
      untracked(() => void this.challenges.requestMonth(monthOf(selected)));
    });
    void this.store.load(day ?? undefined);
    void this.challenges.load();
    void this.repairs.load();
  }

  /** Change de jour en empilant l'adresse : Retour revient au jour d'avant. */
  private navigateTo(day: string, replaceUrl = false): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { jour: day === todayUtc(new Date()) ? null : day },
      queryParamsHandling: 'merge',
      replaceUrl,
    });
  }

  /** Jour voisin (`delta` > 0 vers le futur) ; sans effet au bout de la liste. */
  protected go(delta: number): void {
    const next = shiftDay(this.store.dashboard()?.availableDays ?? [], this.store.selectedDay(), delta);
    if (next !== null) void this.navigateTo(next);
  }

  protected goTo(day: string): void {
    if (day !== this.store.selectedDay()) void this.navigateTo(day);
  }

  /** « Aucun jour », « 1 jour », « N jours » recalculés : trois libellés, « 0 jour » étant faux. */
  protected doneKey(recomputed: number): string {
    if (recomputed === 0) return 'admin.challenges.recomputeAllDoneNone';
    return recomputed === 1 ? 'admin.challenges.recomputeAllDoneOne' : 'admin.challenges.recomputeAllDone';
  }

  /** Recalcule le jour affiché, puis relit l'accueil : les chiffres du jour viennent de la photo figée, que le recalcul vient de refaire. */
  protected async recompute(): Promise<void> {
    const day = this.store.selectedDay();
    if (day === null) return;
    await this.challenges.recompute(day);
    if (!this.challenges.recomputeErrors()[day]) await this.store.load(day);
  }

  /**
   * Refait la photo figée de tous les jours terminés, puis relit les défis et l'accueil : les chiffres de chaque jour viennent de cette photo.
   * Même si des jours ont échoué, les autres sont refaits : on relit dès qu'on a un compte rendu.
   */
  protected async recomputeAll(): Promise<void> {
    await this.challenges.recomputeAll();
    if (this.challenges.recomputeAllResult() === null) return;
    const day = this.store.selectedDay();
    await Promise.all([this.challenges.load(), day === null ? Promise.resolve() : this.store.load(day)]);
  }

  /** Générer le défi du jour ou le refaire : confirmation avec le détail de ce qui change, puis l'action. */
  protected async requestRepair(action: 'generate' | 'regenerate'): Promise<void> {
    const tracks = (this.repairs.repair()?.tracks ?? []).map(trackLabel).join(NEW_LINE);
    await this.confirmThenRepair(action, undefined, { tracks });
  }

  /** Remplacer le morceau de cette position : confirmation qui nomme le morceau retiré, puis l'action. */
  protected async requestReplace(position: number): Promise<void> {
    const track = this.repairs.repair()?.tracks.find(t => t.position === position);
    if (!track) return;
    await this.confirmThenRepair('replace', position, { track: trackLabel(track) });
  }

  private async confirmThenRepair(action: RepairAction, position: number | undefined, params: Record<string, string>): Promise<void> {
    const scope = `admin.dashboard.repair.confirm.${action}`;
    const confirmed = await this.modal.confirm({
      title: this.translate.instant(`${scope}.title`),
      body: this.translate.instant(`${scope}.body`, params),
      confirmLabel: this.translate.instant(`${scope}.yes`),
      cancelLabel: this.translate.instant('admin.dashboard.repair.confirm.no'),
      tone: action === 'generate' ? 'default' : 'danger',
    });
    if (!confirmed) return;
    await this.repairs.run(action, position);
    // Pas de mutation locale : l'écran relit le défi du jour, ses stats et l'état de la réparation (déjà relu par le store).
    const day = this.store.selectedDay();
    await Promise.all([this.challenges.load(), day === null ? Promise.resolve() : this.store.load(day)]);
  }

  protected openChart(track: ChallengeTrackStats): void {
    this.modal.open(TrackChartDialog, { data: { track }, maxWidth: CHART_DIALOG_MAX_WIDTH });
  }
}
