import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CatalogueClient } from '../../api/catalogue/api.generated';
import { CatalogueApi } from './catalogue.api';

describe('CatalogueApi : extrait et versions d\'un morceau', () => {
  const sought = { artist: 'Queen', title: 'Under Pressure', deezerTrackId: 3098519 };
  const results = [
    { deezerTrackId: 4091932171, artist: 'Queen', title: 'Under Pressure (feat. David Bowie)', previewUrl: 'https://preview/a.mp3' },
    { deezerTrackId: 4092342311, artist: 'Queen', title: 'Under Pressure (Live)', previewUrl: undefined },
    { deezerTrackId: 3098519, artist: 'Queen', title: 'Under Pressure', previewUrl: 'https://preview/own.mp3' },
  ];
  const client = {
    searchDeezer: vi.fn(() => of(results)),
    updateTrack: vi.fn(() => of({})),
    clearTheme: vi.fn(() => of({ removed: 7 })),
    sendTrackToVote: vi.fn(() => of({ created: true })),
    getContributor: vi.fn(),
  };
  let api: CatalogueApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [CatalogueApi, { provide: CatalogueClient, useValue: client }] });
    api = TestBed.inject(CatalogueApi);
  });

  it('écoute l\'extrait du résultat qui a le même identifiant Deezer', async () => {
    expect(await api.findPreviewUrl(sought)).toBe('https://preview/own.mp3');
    expect(client.searchDeezer).toHaveBeenCalledWith('Queen Under Pressure');
  });

  it('ne se rabat jamais sur un autre résultat : sans son identifiant dans la recherche, pas d\'extrait', async () => {
    expect(await api.findPreviewUrl({ ...sought, deezerTrackId: 999 })).toBeNull();
  });

  it('ne rend pas d\'extrait quand le résultat de même identifiant n\'en a pas', async () => {
    expect(await api.findPreviewUrl({ ...sought, deezerTrackId: 4092342311 })).toBeNull();
  });

  it('propose les autres versions qui ont un extrait, sans le morceau lui-même', async () => {
    const found = await api.findReplacements(sought);

    expect(found.map(r => r.deezerTrackId)).toEqual([4091932171]);
  });

  it('remplace la source du morceau par l\'identifiant choisi', async () => {
    await api.replaceSource(645, 4091932171);

    expect(client.updateTrack).toHaveBeenCalledWith(645, { deezerTrackId: 4091932171 });
  });

  it('vide un thème en une requête et rend le nombre de liens retirés', async () => {
    expect(await api.clearTheme(3)).toBe(7);
    expect(client.clearTheme).toHaveBeenCalledWith(3);
  });

  it('envoie un morceau Deezer au vote et dit si le sas l\'a créé', async () => {
    expect(await api.sendTrackToVote(42)).toEqual({ created: true });
    expect(client.sendTrackToVote).toHaveBeenCalledWith({ deezerTrackId: 42 });
  });

  it('lit les votes donnés d\'un contributeur : choix et décision normalisés', async () => {
    client.getContributor.mockReturnValue(of({
      playerId: 'p1', proposed: 0, pending: 0, added: 0, dismissed: 0, recent: [], voted: 2,
      recentVotes: [
        { deezerTrackId: 1, artist: 'A', title: 'T1', choice: 'yes', votedAt: '2026-12-01T10:00:00Z', outcome: 'pending', decidedAt: undefined },
        { deezerTrackId: 2, artist: 'B', title: 'T2', choice: 'autre', votedAt: '2026-12-02T10:00:00Z', outcome: 'added', decidedAt: '2026-12-03T10:00:00Z' },
      ],
    }));

    const contributor = await api.getContributor('p1');

    expect(contributor.voted).toBe(2);
    expect(contributor.votes.map(v => [v.deezerTrackId, v.choice, v.outcome])).toEqual([[1, 'yes', 'pending'], [2, 'unknown', 'added']]);
    expect(contributor.votes[0].decidedAt).toBeNull();
  });
});
