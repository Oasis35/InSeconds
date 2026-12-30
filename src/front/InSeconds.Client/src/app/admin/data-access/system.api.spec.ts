import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminClient } from '../../api/admin/api.generated';
import { CatalogueClient } from '../../api/catalogue/api.generated';
import { DailyClient } from '../../api/daily/api.generated';
import { SystemApi } from './system.api';

describe('SystemApi', () => {
  const client = { getSystemInfo: vi.fn() };
  const catalogue = { getCatalogueHealth: vi.fn() };
  const daily = { getNextChallenge: vi.fn() };
  let api: SystemApi;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SystemApi, { provide: AdminClient, useValue: client }, { provide: CatalogueClient, useValue: catalogue }, { provide: DailyClient, useValue: daily },
      ],
    });
    api = TestBed.inject(SystemApi);
  });

  it('rend le commit de l\'API et la dernière sauvegarde, instant en texte ISO', async () => {
    client.getSystemInfo.mockReturnValue(of({
      commit: 'abc1234', lastBackupAt: new Date('2026-11-04T03:00:41Z'), lastBackupOffSite: true, backupFailure: undefined,
      lastRestoreTestAt: new Date('2026-11-04T04:01:37Z'),
      restoreTestFailure: { at: new Date('2026-11-03T04:01:00Z'), step: 'content', message: 'players.players : 20 lignes contre 120' },
    }));

    expect(await api.getInfo()).toEqual({
      commit: 'abc1234', lastBackupAt: '2026-11-04T03:00:41.000Z', lastBackupOffSite: true, backupFailure: null,
      lastRestoreTestAt: '2026-11-04T04:01:37.000Z',
      restoreTestFailure: { at: '2026-11-03T04:01:00.000Z', step: 'content', message: 'players.players : 20 lignes contre 120' },
    });
  });

  it('hors image de prod et sans sauvegarde : tout est vide', async () => {
    client.getSystemInfo.mockReturnValue(of({
      commit: undefined, lastBackupAt: undefined, lastBackupOffSite: undefined, backupFailure: undefined, lastRestoreTestAt: undefined,
      restoreTestFailure: undefined,
    }));

    expect(await api.getInfo()).toEqual({
      commit: null, lastBackupAt: null, lastBackupOffSite: null, backupFailure: null, lastRestoreTestAt: null, restoreTestFailure: null,
    });
  });

  it('rend l\'état du pool', async () => {
    catalogue.getCatalogueHealth.mockReturnValue(of({ missingPreviewCount: 3, missingWaveformCount: 0 }));

    expect(await api.getCatalogueHealth()).toEqual({
      missingPreviewCount: 3, missingWaveformCount: 0, youtubeQuotaResumesAt: null, youtubePendingCount: null, lastSuggestion: null, lastSpotifyFailure: null, lastAppleMusicFailure: null,
    });
  });

  it('rend la file des clips YouTube et la dernière suggestion', async () => {
    catalogue.getCatalogueHealth.mockReturnValue(of({
      missingPreviewCount: 0, missingWaveformCount: 0, youtubeQuotaResumesAt: new Date('2026-12-15T08:00:00Z'), youtubePendingCount: 12,
      lastSuggestion: { at: new Date('2026-12-14T10:30:00Z'), added: 7, seen: 80, sasFull: false },
      lastSpotifyFailure: { at: new Date('2026-12-14T11:00:00Z'), reason: 'timeout' },
      lastAppleMusicFailure: { at: new Date('2026-12-14T12:00:00Z'), reason: 'unreadable' },
    }));

    expect(await api.getCatalogueHealth()).toEqual({
      missingPreviewCount: 0, missingWaveformCount: 0, youtubeQuotaResumesAt: '2026-12-15T08:00:00.000Z', youtubePendingCount: 12,
      lastSuggestion: { at: '2026-12-14T10:30:00.000Z', added: 7, seen: 80, sasFull: false },
      lastSpotifyFailure: { at: '2026-12-14T11:00:00.000Z', reason: 'timeout' },
      lastAppleMusicFailure: { at: '2026-12-14T12:00:00.000Z', reason: 'unreadable' },
    });
  });

  it('rend le défi de demain, jour en texte', async () => {
    daily.getNextChallenge.mockReturnValue(of({ date: '2026-11-05', eligibleCount: 212, requiredCount: 5, generated: false }));

    expect(await api.getNextChallenge()).toEqual({ date: '2026-11-05', eligibleCount: 212, requiredCount: 5, generated: false });
  });
});
