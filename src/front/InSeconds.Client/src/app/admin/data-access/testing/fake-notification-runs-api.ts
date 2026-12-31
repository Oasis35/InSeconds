import { Provider } from '@angular/core';
import { NotificationHistory, NotificationPass, NotificationRun, RelaunchPreview } from '../../domain/notification-runs';
import { NotificationRunsApi } from '../notification-runs.api';

export const MORNING: NotificationPass = {
  key: 'morning', name: { fr: 'Matin', en: 'Morning' }, kinds: [{ fr: 'rappel', en: 'reminder' }, { fr: 'gel', en: 'freeze' }], missedAt: null,
};
export const EVENING: NotificationPass = { key: 'evening', name: { fr: 'Soir', en: 'Evening' }, kinds: [{ fr: 'jalon', en: 'milestone' }], missedAt: null };

/** Un passage du matin réussi : 9 rappels, 1 abonnement retiré. */
export function notificationRun(overrides: Partial<NotificationRun> = {}): NotificationRun {
  return {
    id: '1', at: '2026-11-04T08:00:00Z', pass: 'morning', name: MORNING.name, manual: false, state: 'succeeded',
    totals: { sent: 9, removed: 1, failed: 0, kinds: [{ name: { fr: 'rappels', en: 'reminders' }, count: 9 }] }, ...overrides,
  };
}

function defaults() {
  return {
    getHistory: vi.fn<() => Promise<NotificationHistory>>(() => Promise.resolve({ passes: [MORNING, EVENING], runs: [], nextRunAt: null })),
    preview: vi.fn<(pass: string) => Promise<RelaunchPreview>>(() => Promise.resolve({ toSend: 2, alreadySent: 12 })),
    relaunch: vi.fn<(pass: string) => Promise<void>>(() => Promise.resolve()),
  } satisfies Record<keyof NotificationRunsApi, unknown>;
}

export type FakeNotificationRunsApi = ReturnType<typeof defaults>;

/** Faux `NotificationRunsApi` : deux passages, aucune exécution, aucune manquée. */
export function fakeNotificationRunsApi(overrides: Partial<FakeNotificationRunsApi> = {}): FakeNotificationRunsApi {
  return { ...defaults(), ...overrides };
}

export function provideNotificationRunsApiFake(api: FakeNotificationRunsApi = fakeNotificationRunsApi()): Provider {
  return { provide: NotificationRunsApi, useValue: api };
}
