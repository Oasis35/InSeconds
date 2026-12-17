import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { GRAFANA_DASHBOARD_URL, JOBS_DASHBOARD_URL } from '../../data-access/admin-api.providers';
import { ciRunsPage } from '../../data-access/github-ci.api';
import { SystemStore } from '../../data-access/system.store';
import { TomorrowReadinessComponent } from '../../ui/dashboard/tomorrow-readiness/tomorrow-readiness.component';
import { CiLine, TechPanelComponent } from '../../ui/system/tech-panel/tech-panel.component';

/**
 * Système (`/admin/systeme`, domaine Pilotage) : une grille de cartes (une colonne sur téléphone, jusqu'à trois sur un écran large) avec les
 * alertes en tête, puis le panneau technique (déploiement, API, sauvegardes, catalogue, tâches de la nuit, CI), la carte « Demain » (téléphone
 * seulement : sur PC elle n'est nulle part), puis un lien vers la page Réglages (l'identifiant du navigateur et la déconnexion sont dans le pied de
 * menu de la coque). Le `SystemStore` est celui de la coque, qui lit l'état une fois l'admin reconnu : la page ne lit rien d'elle-même.
 */
@Component({
  selector: 'app-system-page',
  imports: [TranslatePipe, RouterLink, TechPanelComponent, TomorrowReadinessComponent],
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
        [jobs]="system.jobs()" [jobsFailed]="system.lastRunsFailed()" [ci]="ciLines()" [jobsUrl]="jobsUrl" [grafanaUrl]="grafanaUrl"
        [catalogue]="system.catalogue()" [nextChallenge]="system.nextChallengeState()">
        @if (!wide()) {
          <!-- Téléphone : « Demain » n'a pas de rail, la carte est ici. -->
          <app-tomorrow-readiness [readiness]="system.tomorrow()" />
        }
        <a routerLink="/admin/reglages" class="col-span-full rounded-xl p-4 min-w-0 min-h-11 flex items-center justify-between gap-3 hover:text-(--text-hi)" style="background:var(--bg-surface)" data-testid="settings-link">
          <span class="flex flex-col gap-0.5 min-w-0">
            <span class="text-sm font-semibold" style="color:var(--text-hi)">{{ 'admin.system.settingsLink.title' | translate }}</span>
            <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.system.settingsLink.hint' | translate }}</span>
          </span>
          <span aria-hidden="true" style="color:var(--text-muted)">›</span>
        </a>
      </app-tech-panel>
    </div>
  `,
})
export class SystemPage {
  protected readonly system = inject(SystemStore);
  protected readonly wide = inject(WIDE_SCREEN);
  protected readonly jobsUrl = inject(JOBS_DASHBOARD_URL);
  protected readonly grafanaUrl = GRAFANA_DASHBOARD_URL;

  /** La CI de la prod puis du staging, chacune liée à son dernier passage (ou à la liste des passages de sa branche). */
  protected readonly ciLines = computed<CiLine[]>(() => this.system.ciRuns().map(({ branch, run }) => ({
    labelKey: branch === 'main' ? 'admin.system.ciProd' : 'admin.system.ciStaging',
    run,
    url: ciRunsPage(branch),
  })));
}
