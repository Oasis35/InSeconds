import { ChangeDetectionStrategy, Component, DestroyRef, Injector, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { GRAFANA_DASHBOARD_URL, JOBS_DASHBOARD_URL } from '../../data-access/admin-api.providers';
import { WATCH_RUNS_PAGE, ciRunsPage } from '../../data-access/github-ci.api';
import { SystemStore } from '../../data-access/system.store';
import { NotificationHistory, relaunchSettled } from '../../domain/notification-runs';
import { TomorrowReadinessComponent } from '../../ui/dashboard/tomorrow-readiness/tomorrow-readiness.component';
import { NotificationRunsComponent } from '../../ui/system/notification-runs/notification-runs.component';
import { CiLine, TechPanelComponent } from '../../ui/system/tech-panel/tech-panel.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { RelaunchPassData, RelaunchPassDialog } from './relaunch-pass/relaunch-pass.dialog';

/** Une relance dure quelques secondes : on relit son état jusqu'à ce qu'elle soit finie, une minute au plus. */
const FOLLOW_INTERVAL_MS = 3_000;
const FOLLOW_ATTEMPTS = 20;

/**
 * Système (`/admin/systeme`, domaine Pilotage) : une grille de cartes (une colonne sur téléphone, jusqu'à trois sur un écran large) avec les
 * alertes en tête, puis le panneau technique (déploiement, API, sauvegardes, catalogue, tâches de la nuit, CI), la carte « Demain » (téléphone
 * seulement : sur PC elle n'est nulle part). L'identifiant du navigateur et la déconnexion sont dans le pied de menu de la coque. Le `SystemStore` est celui de la coque, qui lit l'état une fois l'admin reconnu : la page ne lit rien d'elle-même, sauf une sonde `/health` à l'ouverture, pour la latence, et les passages des notifications après une relance.
 */
@Component({
  selector: 'app-system-page',
  imports: [TranslatePipe, TechPanelComponent, NotificationRunsComponent, TomorrowReadinessComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0' },
  template: `
    <div class="w-full max-w-6xl mx-auto" data-testid="system-page">
      <h1 class="sr-only">{{ 'admin.nav.system' | translate }}</h1>
      <app-tech-panel
        [deployedAt]="system.build.deployedAt" [frontCommit]="system.build.commit" [apiCommit]="system.info()?.commit ?? null"
        [branch]="system.build.branch" [branchHead]="system.branchHead()" [verdict]="system.verdict()"
        [apiDown]="system.health.state() === 'ko'" [latencyMs]="system.health.latencyMs()"
        [backup]="system.backup()" [backupAt]="system.info()?.lastBackupAt ?? null" [backupOffSite]="system.info()?.lastBackupOffSite ?? null" [backupExpected]="system.backupExpected()" [alerts]="system.alertList()"
        [backupFailure]="system.info()?.backupFailure ?? null" [restoreTest]="system.restoreTest()"
        [restoreTestAt]="system.info()?.lastRestoreTestAt ?? null" [restoreTestFailure]="system.info()?.restoreTestFailure ?? null"
        [jobs]="system.jobs()" [jobsFailed]="system.lastRunsFailed()" [ci]="ciLines()" [watch]="system.watch()" [watchUrl]="watchUrl" [jobsUrl]="jobsUrl" [grafanaUrl]="grafanaUrl"
        [catalogue]="system.catalogue()" [nextChallenge]="system.nextChallengeState()" [lang]="language.current()">
        <app-notification-runs techNotifications [history]="system.notifications()" [failed]="system.notificationsFailed()" [now]="system.readAt()"
          [lang]="language.current()" (relaunch)="openRelaunch()" />
        @if (!wide()) {
          <!-- Téléphone : « Demain » n'a pas de rail, la carte est ici. -->
          <app-tomorrow-readiness [readiness]="system.tomorrow()" />
        }
      </app-tech-panel>
    </div>
  `,
})
export class SystemPage {
  protected readonly system = inject(SystemStore);
  protected readonly language = inject(LanguageService);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  private destroyed = false;
  protected readonly wide = inject(WIDE_SCREEN);
  protected readonly jobsUrl = inject(JOBS_DASHBOARD_URL);
  protected readonly grafanaUrl = GRAFANA_DASHBOARD_URL;
  protected readonly watchUrl = WATCH_RUNS_PAGE;

  /** La CI de la prod puis du staging, chacune liée à son dernier passage (ou à la liste des passages de sa branche). */
  protected readonly ciLines = computed<CiLine[]>(() => this.system.ciRuns().map(({ branch, run }) => ({
    labelKey: branch === 'main' ? 'admin.system.ciProd' : 'admin.system.ciStaging',
    run,
    url: ciRunsPage(branch),
  })));

  constructor() {
    this.system.health.check();
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
  }

  protected openRelaunch(): void {
    const history = this.system.notifications();
    if (!history) return;
    const ref = this.modal.open<boolean, RelaunchPassData, RelaunchPassDialog>(RelaunchPassDialog, {
      data: { passes: history.passes, selected: history.runs.find(run => run.pass)?.pass ?? null, lang: this.language.current() },
      maxWidth: '32rem', injector: this.injector,
    });
    ref.closed.subscribe(sent => {
      if (sent) void this.followRelaunch(history);
    });
  }

  private async followRelaunch(before: NotificationHistory): Promise<void> {
    for (let attempt = 0; attempt < FOLLOW_ATTEMPTS && !this.destroyed; attempt++) {
      await this.system.loadNotifications();
      const history = this.system.notifications();
      // Une lecture ratée laisse l'ancien historique : la relance n'y est pas, on relit.
      if (history && relaunchSettled(before, history)) return;
      await new Promise(resolve => setTimeout(resolve, FOLLOW_INTERVAL_MS));
    }
  }
}
