import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CatalogueClient } from '../../api/catalogue/api.generated';
import { NO_SUBSTITUTION_FILTERS } from '../domain/admin-substitution';
import { AdminSubstitutionsApi } from './substitutions.api';

describe('AdminSubstitutionsApi', () => {
  const client = { listSubstitutions: vi.fn(), replaceSubstitution: vi.fn(), confirmSubstitution: vi.fn(), rejectSubstitution: vi.fn(), restoreSubstitution: vi.fn() };
  const raw = {
    id: 5, originalDeezerTrackId: 11, originalArtist: 'A', originalTitle: 'T', originalDurationSeconds: undefined, replacementDeezerTrackId: 12, replacementArtist: 'B',
    replacementTitle: 'U', replacementDurationSeconds: 200, isrc: undefined, kind: 'close_version', origin: 'spotify', status: 'rejected', decision: 'unreviewed', foundBy: undefined,
    durationGapSeconds: undefined, reasons: ['remaster'], playlists: [{ id: 3, title: 'Mes tubes' }], createdAt: new Date('2026-12-01T10:00:00Z'), decidedAt: undefined, rejectedAt: undefined,
  };

  function create(): AdminSubstitutionsApi {
    TestBed.configureTestingModule({ providers: [AdminSubstitutionsApi, { provide: CatalogueClient, useValue: client }] });
    return TestBed.inject(AdminSubstitutionsApi);
  }

  it('convertit une ligne : valeurs absentes en null, statut en booléen', async () => {
    client.listSubstitutions.mockReturnValue(of({ items: [raw], total: 1, toReview: 4, reviewed: 3, rejected: 2, chosen: 1, closeVersions: 5 }));

    const page = await create().list(NO_SUBSTITUTION_FILTERS, 1, 30);

    expect(page.items[0]).toMatchObject({ id: 5, originalDurationSeconds: null, rejected: true, gapSeconds: null, reasons: ['remaster'], playlists: [{ id: 3, title: 'Mes tubes' }] });
    expect(page.playlist).toBeNull();
    expect(page.counts).toEqual({ toReview: 4, reviewed: 3, rejected: 2, chosen: 1, closeVersions: 5 });
  });

  it('envoie la vue, les versions proches, le texte et la taille de l\'échantillon', async () => {
    client.listSubstitutions.mockReturnValue(of({ items: [], total: 0, toReview: 0, reviewed: 0, rejected: 0, chosen: 0, closeVersions: 0 }));

    await create().list({ view: 'reviewed', closeOnly: true, text: ' daft ', sample: true, playlist: null }, 2, 30);

    expect(client.listSubstitutions).toHaveBeenCalledWith('reviewed', 2, undefined, undefined, 'daft', undefined, 2, 30, 20, undefined);
  });

  it('envoie la playlist et rend son en-tête (taille annoncée inconnue : null)', async () => {
    client.listSubstitutions.mockReturnValue(of({ items: [], total: 0, toReview: 0, reviewed: 0, rejected: 0, chosen: 0, closeVersions: 0, playlist: { id: 4, title: 'Mes tubes' } }));

    const page = await create().list({ ...NO_SUBSTITUTION_FILTERS, playlist: 4, view: 'all' }, 1, 30);

    expect(client.listSubstitutions).toHaveBeenCalledWith('all', undefined, undefined, undefined, undefined, undefined, 1, 30, undefined, 4);
    expect(page.playlist).toEqual({ id: 4, title: 'Mes tubes', announced: null });
  });

  it('« Changer » envoie l\'identifiant Deezer choisi', async () => {
    client.replaceSubstitution.mockReturnValue(of(undefined));

    await create().replace(5, 777);

    expect(client.replaceSubstitution).toHaveBeenCalledWith(5, { deezerTrackId: 777 });
  });

  it('confirme, refuse et rétablit par identifiant', async () => {
    client.confirmSubstitution.mockReturnValue(of(undefined));
    client.rejectSubstitution.mockReturnValue(of(undefined));
    client.restoreSubstitution.mockReturnValue(of(undefined));
    const api = create();

    await api.confirm(5);
    await api.reject(6);
    await api.restore(7);

    expect(client.confirmSubstitution).toHaveBeenCalledWith(5);
    expect(client.rejectSubstitution).toHaveBeenCalledWith(6);
    expect(client.restoreSubstitution).toHaveBeenCalledWith(7);
  });
});
