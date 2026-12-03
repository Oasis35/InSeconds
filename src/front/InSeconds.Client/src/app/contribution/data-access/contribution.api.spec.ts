import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CatalogueClient } from '../../api/catalogue/api.generated';
import { ContributionApi } from './contribution.api';

describe('ContributionApi', () => {
  const client = { contribSearch: vi.fn(), contribPropose: vi.fn() };

  beforeEach(() => {
    client.contribSearch.mockReset();
    client.contribPropose.mockReset();
    TestBed.configureTestingModule({ providers: [ContributionApi, { provide: CatalogueClient, useValue: client }] });
  });

  it("rend des morceaux du domaine, l'année absente devenant null", async () => {
    client.contribSearch.mockReturnValue(of([
      { deezerTrackId: 1, artist: 'Alizée', title: 'Moi... Lolita', releaseYear: 2000, previewUrl: 'https://cdn.example/1.mp3' },
      { deezerTrackId: 2, artist: 'Alizée', title: 'Inconnu', releaseYear: undefined, previewUrl: 'https://cdn.example/2.mp3' },
    ]));

    const tracks = await TestBed.inject(ContributionApi).search('alizée');

    expect(client.contribSearch).toHaveBeenCalledWith('alizée');
    expect(tracks.map(track => track.releaseYear)).toEqual([2000, null]);
    expect(tracks[0]).toEqual({ deezerTrackId: 1, artist: 'Alizée', title: 'Moi... Lolita', releaseYear: 2000, previewUrl: 'https://cdn.example/1.mp3' });
  });

  it("propose un morceau par son identifiant Deezer", async () => {
    client.contribPropose.mockReturnValue(of({ received: true }));

    await TestBed.inject(ContributionApi).propose(42);

    expect(client.contribPropose).toHaveBeenCalledWith({ deezerTrackId: 42 });
  });
});
