import { candidate } from '../data-access/testing/fake-catalogue-api';
import { DATA_SOURCES, candidatesOf, hasVoteAction, recordingTags, recordingUrl, hasIndicatorDetail, isAddable, isVotable, sortCandidates, sourcesWithData, voteCount, voteTotal, artistTrackKey, hasArtistCompare, Candidate } from './candidates';

describe('candidats', () => {
  it('trie A, B, C, sans priorité, puis par rang décroissant', () => {
    const sorted = sortCandidates([
      candidate({ id: 1, priority: null, rank: 900 }), candidate({ id: 2, priority: 'B', rank: 10 }),
      candidate({ id: 3, priority: 'A', rank: 5 }), candidate({ id: 4, priority: 'A', rank: 50 }),
    ]);
    expect(sorted.map(c => c.id)).toEqual([4, 3, 2, 1]);
  });

  it('filtre par vue et par priorité', () => {
    const list = [candidate({ id: 1, priority: 'A' }), candidate({ id: 2, isDismissed: true }), candidate({ id: 3 })];
    expect(candidatesOf(list, 'todo', null).map(c => c.id)).toEqual([1, 3]);
    expect(candidatesOf(list, 'dismissed', null).map(c => c.id)).toEqual([2]);
    expect(candidatesOf(list, 'todo', 'none').map(c => c.id)).toEqual([3]);
    expect(candidatesOf(list, 'todo', 'A').map(c => c.id)).toEqual([1]);
  });

  it('filtre par origine, en plus de la vue et de la priorité', () => {
    const list = [
      candidate({ id: 1, source: 'suggestion', priority: 'A' }), candidate({ id: 2, source: 'contributor' }), candidate({ id: 3, source: 'suggestion' }),
    ];
    expect(candidatesOf(list, 'todo', null, 'suggestion').map(c => c.id)).toEqual([1, 3]);
    expect(candidatesOf(list, 'todo', 'A', 'suggestion').map(c => c.id)).toEqual([1]);
    expect(candidatesOf(list, 'todo', null, null).map(c => c.id)).toEqual([1, 2, 3]);
  });

  it('filtre la vue « Au vote » : seulement les candidats au vote, jamais un écarté', () => {
    const list = [candidate({ id: 1, inVote: true }), candidate({ id: 2 }), candidate({ id: 3, inVote: true, isDismissed: true })];
    expect(candidatesOf(list, 'vote', null).map(c => c.id)).toEqual([1]);
    expect(candidatesOf(list, 'todo', null).map(c => c.id)).toEqual([1, 2]);
    expect(voteCount(list)).toBe(1);
  });

  it('ne laisse soumettre au vote que ce qu\'on pourrait ajouter, pas déjà au vote', () => {
    expect(isVotable(candidate())).toBe(true);
    expect(isVotable(candidate({ inVote: true }))).toBe(false);
    expect(isVotable(candidate({ preview: 'missing' }))).toBe(false);
    expect(isVotable(candidate({ isDismissed: true }))).toBe(false);
    expect(isVotable(candidate({ inCatalogue: true }))).toBe(false);
  });

  it('additionne les voix', () => {
    expect(voteTotal({ yes: 5, no: 2, unknown: 1 })).toBe(8);
  });

  describe('sources de données', () => {
    it('range les sources dans l\'ordre Contributeurs, Joueurs, Deezer', () => {
      const full = candidate({ inVote: true, artistFoundPercent: 62, rank: 500_000 });

      expect(sourcesWithData(full)).toEqual(['contributors', 'players', 'deezer']);
    });

    it('une source sans donnée n\'a pas de ligne', () => {
      expect(sourcesWithData(candidate({ rank: 500_000 }))).toEqual(['deezer']);
      expect(sourcesWithData(candidate({ rank: null, releaseYear: null }))).toEqual([]);
    });

    it('un candidat écarté n\'est plus au vote : pas de ligne de vote', () => {
      expect(sourcesWithData(candidate({ inVote: true, isDismissed: true }))).not.toContain('contributors');
    });

    it('les playlists font exister le bloc Deezer, l\'année jamais', () => {
      const bare = candidate({ rank: null, artistFans: null, releaseYear: 1995, playlistCount: 2 });

      expect(sourcesWithData(bare)).toEqual(['deezer']);
      expect(sourcesWithData({ ...bare, playlistCount: null })).toEqual([]);
    });

    it('une fiche MusicBrainz a sa ligne et de quoi déplier, sinon rien', () => {
      const recording = { recordingId: 'abc', year: 2001, country: 'US', isCover: true, isLive: false };
      const found = candidate({ rank: null, musicBrainz: recording });

      expect(sourcesWithData(found)).toEqual(['musicbrainz']);
      expect(hasIndicatorDetail(found)).toBe(true);
    });

    it('ne signale que la reprise et le live, et mène à la fiche de l\'enregistrement', () => {
      const recording = { recordingId: 'abc', year: null, country: null, isCover: true, isLive: true };

      expect(recordingTags(candidate({ musicBrainz: recording }))).toEqual(['cover', 'live']);
      expect(recordingTags(candidate({ musicBrainz: { ...recording, isCover: false, isLive: false } }))).toEqual([]);
      expect(recordingTags(candidate())).toEqual([]);
      expect(recordingUrl(recording)).toBe('https://musicbrainz.org/recording/abc');
    });

    it('un fan à zéro est une donnée, une valeur absente non', () => {
      expect(sourcesWithData(candidate({ rank: null, artistFans: 0, releaseYear: null }))).toEqual(['deezer']);
      expect(sourcesWithData(candidate({ rank: null, artistFans: null, releaseYear: null }))).toEqual([]);
    });

    it('un candidat proposé hors vote garde son bloc Contributeurs, pour lire ses proposants', () => {
      const proposed = candidate({ source: 'contributor', proposalCount: 3, proposedBy: 'Lucas', inVote: false, rank: 10 });

      expect(sourcesWithData(proposed)).toEqual(['contributors', 'deezer']);
    });

    it('a de quoi se déplier dès qu\'une source ou un proposant a quelque chose à dire', () => {
      expect(hasIndicatorDetail(candidate({ rank: null, releaseYear: null }))).toBe(false);
      expect(hasIndicatorDetail(candidate({ rank: null, releaseYear: null, proposalCount: 2 }))).toBe(true);
      expect(hasIndicatorDetail(candidate({ rank: 10 }))).toBe(true);
    });
  });


  it('ne laisse cocher que ce qui est lu, écoutable, pas au pool ni en cours d’ajout', () => {
    expect(isAddable(candidate())).toBe(true);
    expect(isAddable(candidate({ status: 'pending' }))).toBe(false);
    expect(isAddable(candidate({ preview: 'missing' }))).toBe(false);
    expect(isAddable(candidate({ inCatalogue: true }))).toBe(false);
    expect(isAddable(candidate({ isAdding: true }))).toBe(false);
  });


  describe('source YouTube', () => {
    const bare = candidate({ rank: null });
    it('ajoute youtube en dernier quand les vidéos sont configurées et que le candidat a une vidéo', () => {
      const full = candidate({ inVote: true, artistFoundPercent: 40, rank: 10, youtubeVideoId: 'abc', youtubeState: 'found' });
      expect(sourcesWithData(full, true)).toEqual(['contributors', 'players', 'deezer', 'youtube']);
    });

    it('ne dit rien de YouTube quand les vidéos ne sont pas configurées (ou par défaut)', () => {
      const found = candidate({ youtubeVideoId: 'abc', youtubeState: 'found' });
      expect(sourcesWithData(found, false)).not.toContain('youtube');
      expect(sourcesWithData(found)).not.toContain('youtube');
    });

    it('donne sa source à une vidéo, à plusieurs correspondances, à un introuvable, et (pour coller un lien) à un clip retiré ou pas encore cherché sur un morceau lu', () => {
      expect(sourcesWithData(candidate({ rank: null, youtubeVideoId: 'abc', youtubeState: 'found' }), true)).toEqual(['youtube']);
      expect(sourcesWithData(candidate({ rank: null, youtubeVideoId: 'abc', youtubeState: 'ambiguous' }), true)).toEqual(['youtube']);
      expect(sourcesWithData(candidate({ rank: null, youtubeVideoId: null, youtubeState: 'ambiguous' }), true)).toEqual(['youtube']);
      expect(sourcesWithData({ ...bare, youtubeVideoId: null, youtubeState: 'missing' as const }, true)).toEqual(['youtube']);
      expect(sourcesWithData(candidate({ rank: null, youtubeVideoId: null, youtubeState: 'cleared' }), true)).toEqual(['youtube']);
      expect(sourcesWithData(candidate({ rank: null, youtubeVideoId: null, youtubeState: null }), true)).toEqual(['youtube']);
      // Un morceau pas encore lu n'a rien de YouTube tant qu'il n'a pas de clip.
      expect(sourcesWithData(candidate({ rank: null, status: 'pending', youtubeVideoId: null, youtubeState: null }), true)).toEqual([]);
    });

    it('rend toute carte lue dépliable dès que les vidéos sont configurées (coller un lien, chercher sur YouTube)', () => {
      expect(hasIndicatorDetail(bare, true)).toBe(true);
      expect(hasIndicatorDetail({ ...bare, status: 'pending' as const }, true)).toBe(false);
      expect(hasIndicatorDetail(bare)).toBe(false);
    });

    it('compte YouTube dans le détail de la bande', () => {
      expect(hasIndicatorDetail({ ...bare, youtubeState: 'missing' as const }, true)).toBe(true);
      expect(hasIndicatorDetail({ ...bare, youtubeState: 'missing' as const })).toBe(false);
    });

    it('place youtube en dernier de DATA_SOURCES', () => {
      expect(DATA_SOURCES[DATA_SOURCES.length - 1]).toBe('youtube');
    });
  });

  it('propose le vote à un candidat votable ou déjà au vote, jamais sur un écarté', () => {
    expect(hasVoteAction(candidate(), false)).toBe(true);
    expect(hasVoteAction(candidate({ inVote: true, preview: 'missing' }), false)).toBe(true);
    expect(hasVoteAction(candidate({ inCatalogue: true }), false)).toBe(false);
    expect(hasVoteAction(candidate(), true)).toBe(false);
  });
});

describe('hasArtistCompare et artistTrackKey', () => {
  const base = { status: 'ready', similar: null, artistPoolTrackCount: 0 } as unknown as Candidate;

  it('compare quand il y a un proche ou des morceaux de l\'artiste, jamais pour un candidat pas encore lu', () => {
    expect(hasArtistCompare(base)).toBe(false);
    expect(hasArtistCompare({ ...base, artistPoolTrackCount: 1 })).toBe(true);
    expect(hasArtistCompare({ ...base, similar: { title: 'x', inSas: true } })).toBe(true);
    expect(hasArtistCompare({ ...base, status: 'pending', artistPoolTrackCount: 1 })).toBe(false);
  });

  it('donne une clé à part du pool et du sas', () => {
    expect(artistTrackKey({ id: 3, inSas: false })).toBe('artist:t3');
    expect(artistTrackKey({ id: 3, inSas: true })).toBe('artist:c3');
  });
});

