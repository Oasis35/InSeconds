import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ProfileStore } from '../../../account/data-access/profile.store';
import { BrowserIdComponent } from '../../../account/feature/browser-id/browser-id.component';
import { GRAFANA_DASHBOARD_URL, JOBS_DASHBOARD_URL } from '../../data-access/admin-api.providers';
import { ciRunsPage } from '../../data-access/github-ci.api';
import { SystemStore } from '../../data-access/system.store';
import { CiLine, TechPanelComponent } from '../../ui/system/tech-panel/tech-panel.component';

/**
 * Système (`/admin/systeme`, domaine Pilotage) : les alertes en tête, puis le panneau technique complet (déploiement, API, sauvegardes, catalogue, tâches de la nuit, CI) et
 * l'identifiant du navigateur et la déconnexion. Le `SystemStore` et le `ProfileStore` sont ceux de la coque, qui lit l'état une fois
 * l'admin reconnu : la page ne charge rien elle-même.
 */
@Component({
  selector: 'app-system-page',
  imports: [TranslatePipe, TechPanelComponent, BrowserIdComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0' },
  template: `
    <div class="w-full max-w-2xl lg:max-w-xl rounded-xl p-4" style="background:var(--bg-surface)" data-testid="system-page">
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
        <app-browser-id class="pt-2" style="border-top:1px solid var(--border-subtle)" labelKey="admin.system.browser" [spread]="true" />
        <button type="button" (click)="profile.logout()" [disabled]="profile.logoutStatus() === 'pending'"
          class="self-start -mt-1 min-h-11 text-xs transition-colors hover:text-(--text-hi)" style="color:var(--text-faint)">
          {{ 'admin.logout' | translate }}
        </button>
      </app-tech-panel>
    </div>
  `,
})
export class SystemPage {
  protected readonly system = inject(SystemStore);
  protected readonly profile = inject(ProfileStore);
  protected readonly jobsUrl = inject(JOBS_DASHBOARD_URL);
  protected readonly grafanaUrl = GRAFANA_DASHBOARD_URL;

  /** La CI de la prod puis du staging, chacune liée à son dernier passage (ou à la liste des passages de sa branche). */
  protected readonly ciLines = computed<CiLine[]>(() => this.system.ciRuns().map(({ branch, run }) => ({
    labelKey: branch === 'main' ? 'admin.system.ciProd' : 'admin.system.ciStaging',
    run,
    url: ciRunsPage(branch),
  })));
}
