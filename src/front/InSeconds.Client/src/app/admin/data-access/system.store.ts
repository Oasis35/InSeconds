import { InjectionToken, computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withProps, withState } from '@ngrx/signals';
import { environment } from '../../../environments/environment';
import { HealthService } from '../../core/health/health.service';
import { DEPLOYED_AT, FRONT_COMMIT } from '../../core/build/deployed-at';
import { TomorrowReadiness, tomorrowReadiness } from '../domain/day-view';
import { JobLastRun } from '../domain/job';
import { NotificationHistory } from '../domain/notification-runs';
import {
  CI_BRANCHES, CatalogueHealth, CiRun, DeployedBranch, NextChallenge, SystemInfo, WatchRun, alertList, backupExpected, backupTone, expectedNightlyJobs, deployedBranch, deploymentVerdict,
  nextChallengeState, nightlyJobs, watchStale,
} from '../domain/system';
import { GithubCiApi } from './github-ci.api';
import { JobsApi } from './jobs.api';
import { NotificationRunsApi } from './notification-runs.api';
import { SystemApi } from './system.api';

/** Ce que le build du front sait de lui-même (piège 25) : remplacé dans les tests. */
export interface FrontBuild {
  readonly deployedAt: string | null;
  readonly commit: string | null;
  /** La branche que cet environnement déploie (`main`, `env/staging`), aucune en local et en E2E. */
  readonly branch: DeployedBranch | null;
}

export const FRONT_BUILD = new InjectionToken<FrontBuild>('FRONT_BUILD', {
  factory: () => ({ deployedAt: DEPLOYED_AT, commit: FRONT_COMMIT, branch: deployedBranch(environment.name) }),
});

interface SystemState {
  /** Ce que l'API dit d'elle-même ; `null` tant que ce n'est pas lu, ou si la lecture a échoué (`infoFailed`). */
  info: SystemInfo | null;
  infoFailed: boolean;
  /** Le dernier passage de chaque tâche planifiée ; `null` tant que ce n'est pas lu. */
  lastRuns: JobLastRun[] | null;
  lastRunsFailed: boolean;
  /** Les passages de l'envoi des notifications ; `null` tant que ce n'est pas lu. */
  notifications: NotificationHistory | null;
  notificationsFailed: boolean;
  /** Le dernier passage de la CI de chaque branche déployée (`null` : pas lu chez GitHub) ; vide tant que rien n'est lu. */
  ci: Partial<Record<DeployedBranch, CiRun | null>>;
  /** Le dernier passage de la veille des services externes ; `null` s'il n'y en a pas, ou pas lu chez GitHub. */
  watch: WatchRun | null;
  /** Le pool : sans extrait, sans forme d'onde ; `null` tant que ce n'est pas lu (ou en échec : le bloc ne s'affiche pas). */
  catalogue: CatalogueHealth | null;
  /** Le défi de demain ; `null` tant que ce n'est pas lu (ou en échec : la ligne ne s'affiche pas). */
  nextChallenge: NextChallenge | null;
  /** L'heure de la dernière lecture : l'âge de la sauvegarde se juge à cet instant (un `new Date()` dans un `computed` serait figé). */
  readAt: Date;
}

/**
 * Le panneau technique de l'admin, commun à tous les onglets (fourni par la coquille) : le déploiement (commit du front, de l'API, et
 * dernier commit de la branche chez GitHub), la santé de l'API (la sonde `/health` de `HealthService`), la dernière sauvegarde et son contrôle de restauration, le pool
 * (sans extrait, sans forme d'onde), les tâches de la nuit et le défi de demain, les passages des notifications, l'intégration continue de la prod et du staging, et la veille des services externes. Tout est lu en parallèle à l'ouverture de l'admin ; une lecture
 * en échec n'empêche pas les autres.
 */
export const SystemStore = signalStore(
  withState<SystemState>({
    info: null, infoFailed: false, lastRuns: null, lastRunsFailed: false, notifications: null, notificationsFailed: false, ci: {}, watch: null, catalogue: null, nextChallenge: null, readAt: new Date(),
  }),
  withProps(() => ({ build: inject(FRONT_BUILD), health: inject(HealthService) })),
  withComputed(({ info, infoFailed, lastRuns, lastRunsFailed, notifications, notificationsFailed, ci, watch, readAt, build, health, nextChallenge }) => {
    const branchRun = computed(() => (build.branch ? ci()[build.branch] ?? null : null));
    const verdict = computed(() => deploymentVerdict(build.commit, info()?.commit ?? null, branchRun()?.headSha ?? null, branchRun()?.state === 'running'));
    const jobs = computed(() => (lastRuns() ? nightlyJobs(lastRuns() ?? [], readAt(), expectedNightlyJobs(build.branch)) : null));
    // Sans l'état de l'API lu, « aucune sauvegarde » ne prouve rien.
    const backupDue = computed(() => backupExpected(build.branch) && info() !== null);
    const backup = computed(() => backupTone(info()?.lastBackupAt ?? null, readAt(), info()?.backupFailure ?? null));
    const restoreTest = computed(() => backupTone(info()?.lastRestoreTestAt ?? null, readAt(), info()?.restoreTestFailure ?? null));
    const ciRuns = computed(() => CI_BRANCHES.map(branch => ({ branch, run: ci()[branch] ?? null })));
    const next = computed(() => {
      const value = nextChallenge();
      return value ? nextChallengeState(value, lastRuns()) : null;
    });
    const alerts = computed(() => alertList({
      verdict: verdict(), apiDown: health.state() === 'ko', backup: backup(), restoreTest: restoreTest(), backupExpected: backupDue(),
      jobs: jobs() ?? [], ci: ciRuns().map(c => c.run), watch: watch(), watchStale: watchStale(watch(), readAt()), nextChallenge: next(),
      notifications: build.branch ? notifications() : null,
    }));
    return {
      /**
       * Une lecture qui fonde le nombre d'alertes a échoué (l'état de l'API, les tâches ou les notifications) : sans elles, `alerts` vaut 0 sans que ce soit une
       * réponse. Ce qui lit ce nombre pour en faire un témoin (`AdminStatus`) ne le prend pas dans ce cas.
       */
      readFailed: computed(() => infoFailed() || lastRunsFailed() || notificationsFailed()),
      /** Le dernier commit de la branche déployée par cet environnement (lu chez GitHub) ; `null` s'il n'est pas connu. */
      branchHead: computed(() => branchRun()?.headSha ?? null),
      verdict,
      jobs,
      backup,
      /** Le contrôle de restauration de la sauvegarde (`backup-verify.sh`). */
      restoreTest,
      ciRuns,
      /** « Demain » du rail (PC) et de la page Système (téléphone) : prêt, marge faible ou pas prêt ; `null` tant que le défi de demain n'est pas lu. */
      tomorrow: computed<TomorrowReadiness | null>(() => {
        const value = nextChallenge();
        return value ? tomorrowReadiness(value, lastRuns()) : null;
      }),
      /** La ligne « Défi de demain » ; `null` tant que ce n'est pas lu. */
      nextChallengeState: next,
      /** Une sauvegarde est attendue ici (la prod, état de l'API lu) : sans réussite connue, la ligne et l'alerte le disent. */
      backupExpected: backupDue,
      /** Les alertes une à une (clé et sujet) : la liste de la page Système ; `alerts` en est le nombre. */
      alertList: alerts,
      alerts: computed(() => alerts().length),
    };
  }),
  withMethods((store, notificationRuns = inject(NotificationRunsApi)) => ({
    /** Les passages des notifications seuls : relus après une relance, sans refaire toute la lecture. */
    loadNotifications: (): Promise<void> => notificationRuns.getHistory()
      .then(value => patchState(store, { notifications: value, notificationsFailed: false }))
      .catch(() => patchState(store, { notificationsFailed: true })),
  })),
  withMethods((store, system = inject(SystemApi), jobs = inject(JobsApi), github = inject(GithubCiApi)) => ({
    /** Lit l'état de l'API, celui du pool, le défi de demain, les tâches, les notifications, la CI des deux branches et la veille des services externes, en parallèle. */
    async load(): Promise<void> {
      patchState(store, { readAt: new Date() });
      const info = system.getInfo()
        .then(value => patchState(store, { info: value, infoFailed: false }))
        .catch(() => patchState(store, { infoFailed: true }));
      const runs = jobs.getLastRuns()
        .then(value => patchState(store, { lastRuns: value, lastRunsFailed: false }))
        .catch(() => patchState(store, { lastRunsFailed: true }));
      const catalogue = system.getCatalogueHealth()
        .then(value => patchState(store, { catalogue: value }))
        .catch(() => patchState(store, { catalogue: null }));
      const next = system.getNextChallenge()
        .then(value => patchState(store, { nextChallenge: value }))
        .catch(() => patchState(store, { nextChallenge: null }));
      const ci = CI_BRANCHES.map(branch => github.latestRun(branch)
        .then(run => patchState(store, { ci: { ...store.ci(), [branch]: run } })));
      const watch = github.latestWatch().then(value => patchState(store, { watch: value }));
      await Promise.all([info, runs, store.loadNotifications(), catalogue, next, watch, ...ci]);
    },
  })),
);
