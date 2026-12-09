import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CatalogueClient } from '../../api/catalogue/api.generated';
import { ContributionApi } from './contribution.api';

describe('ContributionApi', () => {
  const client = { contribSearch: vi.fn(), contribStatus: vi.fn(), contribPropose: vi.fn(), contribListVotes: vi.fn(), contribCountVotes: vi.fn(), contribCastVote: vi.fn(), contribVotePreview: vi.fn(), contribListProposals: vi.fn(), contribWithdrawProposal: vi.fn(), contribProposalPreview: vi.fn() };

  beforeEach(() => {
    client.contribSearch.mockReset();
    Object.values(client).forEach(fn => fn.mockReset());
    TestBed.configureTestingModule({ providers: [ContributionApi, { provide: CatalogueClient, useValue: client }] });
  });

  it("rend des morceaux du domaine, l'année absente devenant null", async () => {
    client.contribSearch.mockReturnValue(of([
      { deezerTrackId: 1, artist: 'Alizée', title: 'Moi... Lolita', releaseYear: 2000, previewUrl: 'https://cdn.example/1.mp3', alreadyProposed: false, inCatalogue: false, inSas: false },
      { deezerTrackId: 2, artist: 'Alizée', title: 'Inconnu', releaseYear: undefined, previewUrl: 'https://cdn.example/2.mp3', alreadyProposed: false, inCatalogue: false, inSas: false },
    ]));

    const tracks = await TestBed.inject(ContributionApi).search('alizée');

    expect(client.contribSearch).toHaveBeenCalledWith('alizée');
    expect(tracks.map(track => track.releaseYear)).toEqual([2000, null]);
    expect(tracks[0]).toEqual({ deezerTrackId: 1, artist: 'Alizée', title: 'Moi... Lolita', releaseYear: 2000, previewUrl: 'https://cdn.example/1.mp3', alreadyProposed: false, inCatalogue: false, inSas: false });
  });

  it("lit l'interrupteur des propositions", async () => {
    client.contribStatus.mockReturnValue(of({ proposalsOpen: false }));

    expect(await TestBed.inject(ContributionApi).proposalsOpen()).toBe(false);
  });

  it("propose un morceau par son identifiant Deezer", async () => {
    client.contribPropose.mockReturnValue(of({ received: true }));

    await TestBed.inject(ContributionApi).propose(42);

    expect(client.contribPropose).toHaveBeenCalledWith({ deezerTrackId: 42 });
  });

  it("rend ses envois avec une vraie date, annule et relit l'extrait d'un envoi", async () => {
    client.contribListProposals.mockReturnValue(of([{ deezerTrackId: 5, artist: 'A', title: 'T', proposedAt: new Date('2026-12-01T10:00:00Z') }]));
    client.contribWithdrawProposal.mockReturnValue(of(undefined));
    client.contribProposalPreview.mockReturnValue(of({ url: 'https://cdn.example/5.mp3' }));
    const api = TestBed.inject(ContributionApi);

    const list = await api.listProposals();
    await api.withdrawProposal(5);

    expect(list).toEqual([{ deezerTrackId: 5, artist: 'A', title: 'T', proposedAt: new Date('2026-12-01T10:00:00Z') }]);
    expect(client.contribWithdrawProposal).toHaveBeenCalledWith(5);
    expect(await api.proposalPreviewUrl(5)).toBe('https://cdn.example/5.mp3');
  });

  it("rend les morceaux à voter : l'année absente et un choix inconnu deviennent null", async () => {
    client.contribListVotes.mockReturnValue(of([
      { candidateId: 1, artist: 'A', title: 'T', releaseYear: 1999, myChoice: 'yes' },
      { candidateId: 2, artist: 'B', title: 'U', releaseYear: undefined, myChoice: undefined },
      { candidateId: 3, artist: 'C', title: 'V', releaseYear: 2001, myChoice: 'bizarre' },
    ]));

    const votes = await TestBed.inject(ContributionApi).listVotes();

    expect(votes.map(vote => [vote.releaseYear, vote.myChoice])).toEqual([[1999, 'yes'], [null, null], [2001, null]]);
  });

  it('compte, vote et demande un extrait frais', async () => {
    client.contribCountVotes.mockReturnValue(of({ toVote: 4 }));
    client.contribCastVote.mockReturnValue(of(undefined));
    client.contribVotePreview.mockReturnValue(of({ url: 'https://cdn.example/p.mp3' }));
    const api = TestBed.inject(ContributionApi);

    expect(await api.countVotes()).toBe(4);
    await api.castVote(7, 'unknown');
    expect(client.contribCastVote).toHaveBeenCalledWith(7, { choice: 'unknown' });
    expect(await api.votePreviewUrl(7)).toBe('https://cdn.example/p.mp3');
  });
});
