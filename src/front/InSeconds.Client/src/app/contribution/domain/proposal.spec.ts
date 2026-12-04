import { Proposal, filterProposals } from './proposal';

const NOW = new Date('2026-12-04T12:00:00Z');
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);
const LIST: Proposal[] = [
  { deezerTrackId: 1, artist: 'Alizée', title: 'Moi... Lolita', proposedAt: daysAgo(1) },
  { deezerTrackId: 2, artist: 'Air', title: 'Sexy Boy', proposedAt: daysAgo(10) },
  { deezerTrackId: 3, artist: 'Phoenix', title: 'Lisztomania', proposedAt: daysAgo(60) },
];

describe('filterProposals', () => {
  it('sans filtre : tout', () => {
    expect(filterProposals(LIST, '', 'all', NOW)).toHaveLength(3);
  });

  it("cherche l'artiste ou le titre, sans tenir compte de la casse ni des accents", () => {
    expect(filterProposals(LIST, 'ALIZEE', 'all', NOW).map(item => item.deezerTrackId)).toEqual([1]);
    expect(filterProposals(LIST, 'boy', 'all', NOW).map(item => item.deezerTrackId)).toEqual([2]);
  });

  it('filtre par période', () => {
    expect(filterProposals(LIST, '', '7d', NOW).map(item => item.deezerTrackId)).toEqual([1]);
    expect(filterProposals(LIST, '', '30d', NOW).map(item => item.deezerTrackId)).toEqual([1, 2]);
  });

  it('combine le texte et la période', () => {
    expect(filterProposals(LIST, 'air', '7d', NOW)).toEqual([]);
  });
});
