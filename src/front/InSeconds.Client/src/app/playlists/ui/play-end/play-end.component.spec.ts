import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayAnswer } from '../../domain/play';
import { PlayEndComponent } from './play-end.component';
import { rowsOfAnswers } from './play-rows';

const ANSWERS: PlayAnswer[] = [
  { position: 1, artistCorrect: true, titleCorrect: true, score: 1000, listenedSeconds: 0.5, correctArtist: 'Daft Punk', correctTitle: 'Get Lucky', deezerTrackId: 1, coverUrl: null },
  { position: 2, artistCorrect: true, titleCorrect: false, score: 300, listenedSeconds: 3, correctArtist: 'Muse', correctTitle: 'Hysteria', deezerTrackId: 2, coverUrl: null },
  { position: 3, artistCorrect: false, titleCorrect: false, score: 0, listenedSeconds: 10, correctArtist: 'Phoenix', correctTitle: '1901', deezerTrackId: 3, coverUrl: null },
];

describe('rowsOfAnswers', () => {
  it('une ligne par morceau, sans histogramme des autres joueurs', () => {
    const rows = rowsOfAnswers(ANSWERS);

    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatchObject({ position: 2, artist: 'Muse', title: 'Hysteria', score: 300, listenedSeconds: 3, distribution: [], notFoundCount: 0 });
  });
});

describe('PlayEndComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(PlayEndComponent);
    const set = { title: 'Road trip été 2019', score: 1300, rows: rowsOfAnswers(ANSWERS), animate: false, ...inputs };
    for (const [name, value] of Object.entries(set)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, q: (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`) };
  }

  it('montre le score, le nom de la playlist, une barre par morceau et le détail ouvert', () => {
    const { el, q } = render({ maxScore: 3000, verdict: 'correct' });

    expect(q('play-total')?.textContent?.replace(/\D/g, '')).toBe('1300');
    expect(q('play-end-title')?.textContent?.trim()).toBe('Road trip été 2019');
    expect(q('play-verdict')).not.toBeNull();
    expect(q('play-score-max')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="play-bar"]')).toHaveLength(3);
    expect(q('play-detail')?.querySelectorAll('app-track-results-list')).toHaveLength(1);
  });

  it('dit la place parmi les parties du lien, une pastille ambre pour soi, et le score du créateur à un ami', () => {
    const { q, el } = render({ standing: { rank: 2, total: 7 }, creatorScore: 4100, lang: 'fr' });

    expect(q('play-standing-text')?.textContent?.trim()).toBe('playlists.end.standing');
    expect(el.querySelectorAll('[data-testid="play-standing"] li')).toHaveLength(7);
    expect(q('play-creator-score')?.textContent?.replace(/\D/g, '')).toBe('4100');
  });

  it('après un défi lancé à un groupe, « Suivre le défi » mène à l\'onglet des défis de groupe', () => {
    const { q } = render({ canRedraw: true, groups: [{ groupId: 7, name: 'Les Bleus', busy: true, proposed: true }] });

    expect(q('play-group-follow')?.getAttribute('href')).toBe('/playlists/new?vue=defis');
  });

  it('sans défi lancé, pas de « Suivre le défi »', () => {
    expect(render({ canRedraw: true, groups: [{ groupId: 7, name: 'Les Bleus', busy: false, proposed: false }] }).q('play-group-follow')).toBeNull();
  });

  it('montre le classement du groupe avec les pseudos, le sien en évidence', () => {
    const ranking = [{ pseudo: 'Léa', score: 4800, rank: 1, isMe: false }, { pseudo: 'Bob', score: 4200, rank: 2, isMe: true }];
    const { q, el } = render({ groupChallenge: { groupName: 'Les Bleus', memberCount: 5, playedCount: 2, ranking } });

    expect(q('play-group-ranking')?.textContent).toContain('Léa');
    expect(el.querySelectorAll('[data-testid="play-group-row"]')).toHaveLength(2);
  });

  it('ne montre aucun classement de groupe tant que le serveur n\'en rend pas', () => {
    expect(render({ groupChallenge: { groupName: 'Les Bleus', memberCount: 5, playedCount: 2, ranking: null } }).q('play-group-ranking')).toBeNull();
  });

  it('ne montre aucun classement de groupe hors défi de groupe', () => {
    expect(render().q('play-group-ranking')).toBeNull();
  });

  it('un créateur avec un seul groupe a « Défier Les Bleus »', () => {
    const { q } = render({ canRedraw: true, groups: [{ groupId: 7, name: 'Les Bleus', busy: false, proposed: false }] });

    expect(q('play-group-challenge')?.textContent).toContain('playlists.end.groupOne');
    expect(q('play-group-pick')).toBeNull();
  });

  it('un créateur avec plusieurs groupes a « Défier un groupe »', () => {
    const { q } = render({ canRedraw: true, groups: [{ groupId: 7, name: 'Les Bleus', busy: false, proposed: false }, { groupId: 8, name: 'Famille', busy: false, proposed: false }] });

    expect(q('play-group-pick')).not.toBeNull();
    expect(q('play-group-challenge')).toBeNull();
  });

  it('dit « défi lancé » quand le groupe l\'a reçu, et que le groupe est occupé sinon', () => {
    expect(render({ canRedraw: true, groups: [{ groupId: 7, name: 'Les Bleus', busy: true, proposed: true }] }).q('play-group-sent')).not.toBeNull();
  });

  it('un groupe occupé ne se défie pas', () => {
    const { q } = render({ canRedraw: true, groups: [{ groupId: 7, name: 'Les Bleus', busy: true, proposed: false }] });

    expect(q('play-group-challenge')?.hasAttribute('disabled')).toBe(true);
    expect(q('play-group-busy')).not.toBeNull();
  });

  it('sans groupe, ou pour un ami, aucun bouton de défi', () => {
    expect(render({ canRedraw: true }).q('play-group-challenge')).toBeNull();
  });

  it('un ami ne voit pas « Défier » même avec des groupes', () => {
    const { q } = render({ canRedraw: false, groups: [{ groupId: 7, name: 'Les Bleus', busy: false, proposed: false }] });

    expect(q('play-group-challenge')).toBeNull();
  });

  it('nomme le créateur sur son score quand son pseudo est connu', () => {
    expect(render({ standing: { rank: 2, total: 7 }, creatorScore: 4100, creatorPseudo: 'Léa' }).q('play-creator-score')?.textContent).toContain('playlists.end.creatorScoreBy');
  });

  it('garde « Le créateur » sur son score sans pseudo connu', () => {
    expect(render({ standing: { rank: 2, total: 7 }, creatorScore: 4100 }).q('play-creator-score')?.textContent).toContain('playlists.end.creatorScore');
  });

  it('ne dit rien de la place quand on est seul sur le lien ou sans place', () => {
    expect(render({ standing: { rank: 1, total: 1 } }).q('play-standing')).toBeNull();
  });

  it('ne dit pas à la partie sans place ni au créateur le score du créateur', () => {
    expect(render({ standing: null }).q('play-standing')).toBeNull();
  });

  it('le créateur ne voit pas son propre score comme un score à battre', () => {
    expect(render({ standing: { rank: 1, total: 3 }, canRedraw: true, creatorScore: 4100 }).q('play-creator-score')).toBeNull();
  });

  it('le créateur est averti des titres passés faute d\'extrait', () => {
    const { fixture, q } = render({ canRedraw: true, silentCount: 1 });
    expect(q('play-silent')?.textContent?.trim()).toBe('playlists.end.silentOne');

    fixture.componentRef.setInput('silentCount', 2);
    fixture.detectChanges();
    expect(q('play-silent')?.textContent?.trim()).toBe('playlists.end.silentMany');

    fixture.componentRef.setInput('silentCount', 0);
    fixture.detectChanges();
    expect(q('play-silent')).toBeNull();
  });

  it('un ami n\'est jamais averti des titres passés', () => {
    expect(render({ canRedraw: false, silentCount: 2 }).q('play-silent')).toBeNull();
  });

  it('le créateur lit « 50 / 87 titres vus · ton record » : le record est le plus grand du précédent et de cette partie', () => {
    const { fixture, q } = render({ canRedraw: true, progress: { seenTracks: 50, playableTracks: 87, previousBest: 3850 } });

    expect(q('play-progress')?.textContent?.replace(/\s+/g, ' ')).toContain('50 / 87');
    expect(q('play-record')?.textContent?.replace(/\D/g, '')).toBe('3850');
    fixture.componentRef.setInput('score', 4200);
    fixture.detectChanges();
    expect(q('play-record')?.textContent?.replace(/\D/g, '')).toBe('4200');
    expect(q('play-redraw')?.textContent?.trim()).toBe('playlists.end.again');
  });

  it('une partie abandonnée ne fait pas le record : seul le meilleur des parties terminées compte', () => {
    const { q } = render({ canRedraw: true, countsForRecord: false, score: 2000, progress: { seenTracks: 5, playableTracks: 87, previousBest: 1500 } });

    expect(q('play-record')?.textContent?.replace(/\D/g, '')).toBe('1500');
  });

  it('sans taille connue, le créateur lit seulement le nombre de titres vus', () => {
    const { q } = render({ canRedraw: true, progress: { seenTracks: 12, playableTracks: null, previousBest: null } });

    expect(q('play-progress')?.textContent?.replace(/\s+/g, ' ')).toContain('12');
    expect(q('play-progress')?.textContent).not.toContain('/');
  });

  it('sans progression, le bouton du créateur garde son nom d\'avant', () => {
    const { q } = render({ canRedraw: true });

    expect(q('play-progress')).toBeNull();
    expect(q('play-redraw')?.textContent?.trim()).toBe('playlists.ready.redraw');
  });

  it('un ami (qui n\'est pas le créateur) a « Jouer le défi du jour » vers l\'accueil, et rien d\'autre qu\'un lien discret pour un invité', () => {
    const { q } = render({ canRedraw: false, accountNudge: true });

    expect(q('play-daily')?.getAttribute('href')).toBe('/');
    expect(q('play-account')?.getAttribute('href')).toBe('/account/login');
    expect(q('play-redraw')).toBeNull();
  });

  it('un ami avec un compte n\'a pas le lien « Créer un compte »', () => {
    const { q } = render({ canRedraw: false, accountNudge: false });

    expect(q('play-daily')).not.toBeNull();
    expect(q('play-account')).toBeNull();
  });

  it('le créateur a « Tirer 5 autres » et ni « Jouer le défi du jour » ni lien de compte', () => {
    const { q } = render({ canRedraw: true, accountNudge: true });

    expect(q('play-redraw')).not.toBeNull();
    expect(q('play-daily')).toBeNull();
    expect(q('play-account')).toBeNull();
  });

  it('ne montre ni emoji, ni compte à rebours, ni série', () => {
    const { el } = render();

    expect(el.textContent).not.toMatch(/[✅❌]/u);
    expect(el.querySelector('[data-testid="countdown"]')).toBeNull();
  });

  it('la phrase du moment fort n\'apparaît que s\'il y en a un', () => {
    expect(render().q('play-highlight')).toBeNull();
    TestBed.resetTestingModule();
    expect(render({ fastest: { artist: 'Daft Punk', seconds: 0.5 } }).q('play-highlight')?.textContent).toContain('Daft Punk');
  });

  it('« Tirer 5 autres » seulement pour le créateur, désactivé pendant le tirage', () => {
    expect(render().q('play-redraw')).toBeNull();
    TestBed.resetTestingModule();
    const { fixture, q } = render({ canRedraw: true });
    const emitted = vi.fn();
    fixture.componentInstance.redraw.subscribe(emitted);

    (q('play-redraw') as HTMLButtonElement).click();

    expect(emitted).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('redrawing', true);
    fixture.detectChanges();
    expect((q('play-redraw') as HTMLButtonElement).disabled).toBe(true);
  });

  it('un échec de tirage se dit sous le bouton', () => {
    expect(render({ canRedraw: true, redrawFailed: true }).q('play-redraw-error')).not.toBeNull();
  });

  it('le bouton d\'envoi émet « share »', () => {
    const { fixture, el } = render();
    const emitted = vi.fn();
    fixture.componentInstance.share.subscribe(emitted);

    el.querySelector<HTMLButtonElement>('app-share-button button')!.click();

    expect(emitted).toHaveBeenCalledOnce();
  });
});
