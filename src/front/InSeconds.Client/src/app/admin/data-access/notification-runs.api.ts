import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminNotificationRun, NotificationsClient } from '../../api/notifications/api.generated';
import { toJobState } from '../domain/job';
import { NotificationHistory, NotificationRun, RelaunchPreview } from '../domain/notification-runs';

/** Les passages de l'envoi des notifications (page Système) : leurs exécutions, et la relance d'un passage à la main. */
@Injectable()
export class NotificationRunsApi {
  private readonly client = inject(NotificationsClient);

  async getHistory(): Promise<NotificationHistory> {
    const { passes, runs, nextRunAt } = await firstValueFrom(this.client.getAdminNotificationRuns());
    return {
      passes: passes.map(({ key, name, kinds, missedAt }) => ({ key, name, kinds, missedAt: toInstant(missedAt) })),
      runs: runs.map(toRun),
      nextRunAt: toInstant(nextRunAt),
    };
  }

  /** Ce que la relance enverrait. N'envoie rien. */
  async preview(pass: string): Promise<RelaunchPreview> {
    return firstValueFrom(this.client.previewNotificationRelaunch(pass));
  }

  async relaunch(pass: string): Promise<void> {
    await firstValueFrom(this.client.relaunchNotificationPass(pass));
  }
}

function toRun(run: AdminNotificationRun): NotificationRun {
  const { sent, removed, failed, kinds } = run;
  return {
    id: run.id,
    at: toInstant(run.at) ?? '',
    pass: run.pass ?? null,
    name: run.passName ?? null,
    manual: run.manual,
    state: toJobState(run.state),
    totals: sent == null ? null : { sent, removed: removed ?? 0, failed: failed ?? 0, kinds },
  };
}

/** Le client annonce un `Date`, le JSON livre un texte ISO avec fuseau : on le garde tel quel. */
function toInstant(value: Date | string | undefined | null): string | null {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : value.toISOString();
}
