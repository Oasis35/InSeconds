import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ProfileStore } from '../../../account/data-access/profile.store';
import { BrowserIdComponent } from '../../../account/feature/browser-id/browser-id.component';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ModalService } from '../../../ui/modal/modal.service';
import { GRAFANA_DASHBOARD_URL, JOBS_DASHBOARD_URL } from '../../data-access/admin-api.providers';
import { GameSettingsStore } from '../../data-access/game-settings.store';
import { ciRunsPage } from '../../data-access/github-ci.api';
import { SystemStore } from '../../data-access/system.store';
import { settingName } from '../../domain/game-settings';
import { TomorrowReadinessComponent } from '../../ui/dashboard/tomorrow-readiness/tomorrow-readiness.component';
import { GameSettingChange, GameSettingFeedback, GameSettingsComponent } from '../../ui/system/game-settings/game-settings.component';
import { CiLine, TechPanelComponent } from '../../ui/system/tech-panel/tech-panel.component';

/**
 * Système (`/admin/systeme`, domaine Pilotage) : une grille de cartes (une colonne sur téléphone, jusqu'à trois sur un écran large) avec les
 * alertes en tête, puis le panneau technique (déploiement, API, sauvegardes, catalogue, tâches de la nuit, CI), la carte « Demain » (téléphone
 * seulement : sur PC elle est en bas du rail), les réglages du jeu modifiables, l'identifiant du navigateur et la déconnexion. Le `SystemStore`
 * et le `ProfileStore` sont ceux de la coque, qui lit l'état une fois l'admin reconnu ; la page ne lit que les réglages du jeu
 * (`GameSettingsStore`, à son ouverture).
 */
@Component({
  selector: 'app-system-page',
  imports: [TranslatePipe, TechPanelComponent, BrowserIdComponent, GameSettingsComponent, TomorrowReadinessComponent],
  providers: [GameSettingsStore],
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
        <div class="col-span-full rounded-xl p-4 min-w-0" style="background:var(--bg-surface)">
          <app-game-settings [settings]="settings.settings()" [loadFailed]="settings.loadFailed()" [saving]="settings.saving()" [feedback]="feedback()"
            (changeRequested)="change($event)" (retry)="settings.load()" />
        </div>
        <div class="rounded-xl p-4 min-w-0 flex flex-col gap-2" style="background:var(--bg-surface)">
          <app-browser-id labelKey="admin.system.browser" [spread]="true" />
          <button type="button" (click)="profile.logout()" [disabled]="profile.logoutStatus() === 'pending'"
            class="self-start min-h-11 text-xs transition-colors hover:text-(--text-hi)" style="color:var(--text-faint)">
            {{ 'admin.logout' | translate }}
          </button>
        </div>
      </app-tech-panel>
    </div>
  `,
})
export class SystemPage {
  protected readonly system = inject(SystemStore);
  protected readonly profile = inject(ProfileStore);
  protected readonly settings = inject(GameSettingsStore);
  protected readonly wide = inject(WIDE_SCREEN);
  protected readonly jobsUrl = inject(JOBS_DASHBOARD_URL);
  protected readonly grafanaUrl = GRAFANA_DASHBOARD_URL;
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  /** Le dernier enregistrement d'un réglage : accepté ou refusé (clé du message). */
  protected readonly feedback = signal<GameSettingFeedback | null>(null);

  /** La CI de la prod puis du staging, chacune liée à son dernier passage (ou à la liste des passages de sa branche). */
  protected readonly ciLines = computed<CiLine[]>(() => this.system.ciRuns().map(({ branch, run }) => ({
    labelKey: branch === 'main' ? 'admin.system.ciProd' : 'admin.system.ciStaging',
    run,
    url: ciRunsPage(branch),
  })));

  constructor() {
    // Les réglages se lisent à l'ouverture de la page (la coque ne lit que l'état technique).
    effect(() => {
      untracked(() => void this.settings.load());
    });
  }

  /** Confirme (un réglage change le jeu pour tout le monde), enregistre, puis dit ce qui s'est passé ; le serveur recontrôle les bornes. */
  protected async change({ setting, value }: GameSettingChange): Promise<void> {
    const name = settingName(setting.key);
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('admin.system.settings.confirmTitle'),
      body: this.translate.instant('admin.system.settings.confirmBody', {
        label: this.translate.instant('admin.system.settings.label.' + name), from: setting.value, to: value,
      }),
      confirmLabel: this.translate.instant('admin.system.settings.confirmYes'),
      cancelLabel: this.translate.instant('admin.system.settings.confirmNo'),
    });
    if (!confirmed) return;
    this.feedback.set(null);
    const error = await this.settings.save(setting.key, value);
    this.feedback.set({ key: setting.key, messageKey: error ? errorMessageKey(error.code) : null });
  }
}
