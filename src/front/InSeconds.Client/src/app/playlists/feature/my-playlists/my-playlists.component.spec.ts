import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ModalService } from '../../../ui/modal/modal.service';
import { flushMicrotasks } from '../../../core/testing/settle';
import { MemoryStoragePort, StoragePort } from '../../../core/storage/storage.port';
import { CHALLENGE, FakePlaylistsApi, IMPORT, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { GroupAlert } from '../../domain/group-alert';
import { MyPlaylist } from '../../domain/my-playlists';
import { MyPlaylistsComponent } from './my-playlists.component';

const make = (n: number): MyPlaylist => ({ code: `C${n}`, title: `Playlist ${n}`, coverUrl: null, kind: 'deezer', lastActivityAt: new Date(2026, 10, 30 - n), announcedTracks: null, gone: false });
const many = (count: number) => Array.from({ length: count }, (_, i) => make(i + 1));

describe('MyPlaylistsComponent', () => {
  let api: FakePlaylistsApi;
  let storage: MemoryStoragePort;
  let opened: unknown[];
  let sheets: unknown[];
  let answer: boolean | undefined;
  let sheetResult: string | undefined;

  function render(playlists: MyPlaylist[], alerts: GroupAlert[] = [], initialTab: 'playlists' | 'groups' = 'playlists', seen: string | null = null) {
    api = new FakePlaylistsApi();
    storage = new MemoryStoragePort();
    if (seen !== null) storage.set('inseconds.playlists.groupSeen', seen);
    opened = [];
    sheets = [];
    answer = true;
    sheetResult = undefined;
    TestBed.configureTestingModule({ providers: [provideTranslateService(), { provide: ModalService, useValue: { open: (_c: unknown, options: { data: unknown }) => { opened.push(options.data); return { closed: of(answer) }; }, openSheet: (_c: unknown, options: { data: unknown }) => { sheets.push(options.data); return { closed: of(sheetResult) }; } } }, provideRouter([]), provideFakePlaylistsApi(api), { provide: StoragePort, useValue: storage }] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(MyPlaylistsComponent);
    fixture.componentRef.setInput('playlists', playlists);
    fixture.componentRef.setInput('alerts', alerts);
    fixture.componentRef.setInput('initialTab', initialTab);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const rows = () => Array.from(el.querySelectorAll<HTMLElement>('[data-testid="mine-row"]'));
    const click = async (testid: string) => { el.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!.click(); await settle(); };
    const play = async (index: number) => { el.querySelectorAll<HTMLElement>('[data-testid="row-play"]')[index].click(); await settle(); };
    return { fixture, el, settle, rows, click, play, navigate };
  }

  it('une playlist que le serveur a vue disparaître s\'affiche « introuvable », ▶ éteint', async () => {
    const { el } = render([{ ...make(1), gone: true }]);

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent).toContain('playlists.mine.gone');
    expect(el.querySelector<HTMLButtonElement>('[data-testid="row-play"]')!.disabled).toBe(true);
  });

  it('la ligne ouvre la fiche avec le nombre de titres déjà joués', async () => {
    const { click } = render([{ ...make(1), announcedTracks: 1500, seenTracks: 1200 }]);

    await click('row-open');

    expect(sheets).toEqual([{ code: 'C1', title: 'Playlist 1', seen: new Intl.NumberFormat('fr-FR').format(1200), all: false, kind: 'deezer' }]);
  });

  it('« ⋮ » ouvre la même fiche', async () => {
    const { click } = render([{ ...make(1), announcedTracks: 12, seenTracks: 12 }]);

    await click('row-menu');

    expect(sheets).toEqual([{ code: 'C1', title: 'Playlist 1', seen: '12', all: true, kind: 'deezer' }]);
  });

  it('« tout joué » se juge sur les titres jouables, pas sur ceux que la playlist annonce', async () => {
    const { click } = render([{ ...make(1), announcedTracks: 30, currentPlayableTracks: 24, seenTracks: 24 }]);

    await click('row-open');

    expect(sheets).toEqual([{ code: 'C1', title: 'Playlist 1', seen: '24', all: true, kind: 'deezer' }]);
  });

  it('la fiche d\'une playlist faite à la main le dit : sa liste se modifie', async () => {
    const { click } = render([{ ...make(1), kind: 'hand' }]);

    await click('row-open');

    expect(sheets).toEqual([expect.objectContaining({ code: 'C1', kind: 'hand' })]);
  });

  it('une playlist supprimée depuis la fiche disparaît de la liste tout de suite, et la page est prévenue', async () => {
    const { fixture, el, click, rows } = render(many(2));
    const deleted = vi.fn();
    fixture.componentInstance.deleted.subscribe(deleted);
    sheetResult = 'deleted';

    await click('row-open');

    expect(deleted).toHaveBeenCalledOnce();
    expect(rows()).toHaveLength(1);
    expect(el.textContent).not.toContain('Playlist 1');
  });

  it('une fiche fermée sans suppression ne change rien', async () => {
    const { fixture, rows, click } = render(many(2));
    const deleted = vi.fn();
    fixture.componentInstance.deleted.subscribe(deleted);

    await click('row-open');

    expect(deleted).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(2);
  });

  it('▶ tire 5 autres sur la playlist puis ouvre le jeu sur le nouveau lien, en démarrage direct', async () => {
    const { play, navigate } = render(many(2));

    await play(0);

    expect(api.calls).toEqual(['redraw:C1']);
    expect(navigate).toHaveBeenCalledWith(['/p', 'ABCD2345'], { state: { autoStart: true } });
  });

  it('▶ reste en chargement jusqu\'à l\'ouverture du jeu : un second ▶ ne tire rien de plus', async () => {
    const { fixture, play, navigate } = render(many(2));
    let opened!: () => void;
    navigate.mockImplementation(() => new Promise<boolean>(resolve => { opened = () => resolve(true); }));

    await play(0);
    await play(1);

    expect(api.calls).toEqual(['redraw:C1']);
    opened();
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('▶ d\'une playlist dont la liste n\'est plus gardée : elle repart en préparation et la page relit la liste', async () => {
    const { fixture, play, navigate } = render(many(1));
    const changed = vi.fn();
    fixture.componentInstance.importsChanged.subscribe(changed);
    api.redrawQueued = true;

    await play(0);

    expect(changed).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('▶ : Apple Music ne répond pas, la ligne le dit ; fermé, un message le dit', async () => {
    const { el, play } = render(many(1));
    api.outcomes = [{ kind: 'apple_music_unavailable' }, { kind: 'apple_music_closed' }];

    await play(0);
    expect(el.textContent).toContain('playlists.mine.down');
    await play(0);
    expect(el.textContent).toContain('errors.playlists.apple_music_closed');
  });

  it('▶ prévient avant de jouer quand la playlist relue dépasse le plafond, et « Autre playlist » ne lance rien', async () => {
    const { play, navigate } = render(many(1));
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, playableTracks: 600, truncatedFrom: 1500, truncatedAt: 1200 } }];
    answer = false;

    await play(0);

    expect(opened).toEqual([{ announced: 1500, limit: 1200 }]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('▶ : fermer l\'avertissement sans choisir (Échap) ne lance rien', async () => {
    const { play, navigate } = render(many(1));
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, truncatedFrom: 1500, truncatedAt: 1200 } }];
    answer = undefined;

    await play(0);

    expect(opened).toHaveLength(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('▶ ne répète pas l\'avertissement « petite playlist » à chaque tirage', async () => {
    const { play, navigate } = render(many(1));
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, playableTracks: 12, smallPlaylist: true } }];

    await play(0);

    expect(opened).toEqual([]);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('▶ ne prévient pas quand la playlist n\'a pas changé, et joue sur « Jouer quand même »', async () => {
    const { play, navigate } = render(many(2));

    await play(0);
    expect(opened).toEqual([]);
    expect(navigate).toHaveBeenCalledTimes(1);

    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, truncatedFrom: 1500, truncatedAt: 1200 } }];
    await play(1);
    expect(opened).toHaveLength(1);
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('une playlist disparue passe « à réparer », se retient et se filtre', async () => {
    const { el, rows, play, click } = render(many(2));
    api.outcomes = [{ kind: 'playlist_not_found' }];

    await play(1);

    expect(el.querySelector('[data-testid="chip-issues"]')?.textContent).toContain('playlists.mine.issues');
    expect(JSON.parse(storage.get('inseconds.playlists.repair')!)).toEqual({ C2: 'gone' });
    expect((el.querySelectorAll('[data-testid="row-play"]')[1] as HTMLButtonElement).disabled).toBe(true);
    await click('chip-issues');
    expect(rows()).toHaveLength(1);
    await click('chip-all');
    await click('hide-issues');
    expect(rows()).toHaveLength(1);
    expect(storage.get('inseconds.playlists.hideIssues')).toBe('1');
  });

  it('une source qui ne répond pas se note, et un tirage réussi efface la note', async () => {
    const { play, navigate } = render(many(1));
    api.outcomes = [{ kind: 'deezer_unavailable' }];

    await play(0);
    expect(JSON.parse(storage.get('inseconds.playlists.repair')!)).toEqual({ C1: 'down' });
    expect(navigate).not.toHaveBeenCalled();

    await play(0);
    expect(storage.get('inseconds.playlists.repair')).toBeNull();
    expect(navigate).toHaveBeenCalled();
  });

  it('dit la limite sans marquer la playlist', async () => {
    const { el, play } = render(many(1));
    api.outcomes = [{ kind: 'limit_reached' }];

    await play(0);

    expect(el.querySelector('[data-testid="mine-error"]')?.textContent).toContain('errors.playlists.limit_reached');
    expect(storage.get('inseconds.playlists.repair')).toBeNull();
  });

  it('montre 6 lignes puis « + N autres », sans recherche sous le seuil', async () => {
    const { el, rows, click } = render(many(8));

    expect(rows()).toHaveLength(6);
    expect(el.querySelector('[data-testid="mine-search"]')).toBeNull();
    await click('mine-more');
    expect(rows()).toHaveLength(8);
  });

  it('la recherche apparaît au-delà de 8 playlists et filtre', async () => {
    const { el, rows, settle } = render(many(9));
    const search = el.querySelector<HTMLInputElement>('[data-testid="mine-search"]')!;

    search.value = 'playlist 9';
    search.dispatchEvent(new Event('input'));
    await settle();

    expect(rows()).toHaveLength(1);
  });

  it('oublie les marques des défis qui ne sont plus listés', () => {
    api = new FakePlaylistsApi();
    storage = new MemoryStoragePort();
    storage.set('inseconds.playlists.repair', JSON.stringify({ C1: 'gone', PURGE: 'down' }));
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([]), provideFakePlaylistsApi(api), { provide: StoragePort, useValue: storage }] });
    const fixture = TestBed.createComponent(MyPlaylistsComponent);
    fixture.componentRef.setInput('playlists', many(1));
    fixture.detectChanges();

    expect(JSON.parse(storage.get('inseconds.playlists.repair')!)).toEqual({ C1: 'gone' });
  });

  it('seule la première ligne a le ▶ orange', () => {
    const { el } = render(many(3));
    const buttons = Array.from(el.querySelectorAll<HTMLElement>('[data-testid="row-play"]'));

    expect(buttons[0].style.background).toContain('accent-3');
    expect(buttons[1].style.background).not.toContain('accent-3');
  });

  describe('onglet Défis de groupe', () => {
    const alert = (code: string, extra: Partial<GroupAlert> = {}): GroupAlert => ({
      code, title: 'Soirée 90s', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore: 3000, myRank: 2,
      groupId: 1, isMine: true, isActive: true, expiresAt: new Date('2026-12-20T00:00:00Z'), endedAt: null, playedBy: [], ...extra,
    });

    it('sans défi de groupe, pas de puces', () => {
      const { el } = render(many(2));
      expect(el.querySelector('[data-testid="tab-groups"]')).toBeNull();
    });

    it('ouvre sur « Playlists » par défaut, et « Défis de groupe » montre les défis par sections', async () => {
      const { el, click } = render(many(2), [alert('S'), alert('E', { isActive: false, endedAt: new Date('2026-12-16T00:00:00Z') })]);
      expect(el.querySelectorAll('[data-testid="mine-row"]')).toHaveLength(2);
      expect(el.querySelector('[data-testid="group-challenges"]')).toBeNull();

      await click('tab-groups');

      expect(el.querySelectorAll('[data-testid="mine-row"]')).toHaveLength(0);
      expect(el.querySelectorAll('[data-testid="group-section"]')).toHaveLength(2);
      expect(el.querySelectorAll('[data-testid="group-row"]')).toHaveLength(2);
    });

    it('sans aucune playlist mais avec des défis, ouvre directement sur « Défis de groupe »', () => {
      const { el } = render([], [alert('S')]);
      expect(el.querySelector('[data-testid="group-challenges"]')).not.toBeNull();
    });

    it('arrive sur « Défis de groupe » quand la page le demande (« Suivre le défi »)', () => {
      const { el } = render(many(2), [alert('S')], 'groups');
      expect(el.querySelector('[data-testid="group-challenges"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="mine-row"]')).toBeNull();
    });

    it('un défi envoyé ouvre la feuille de suivi, un défi reçu à jouer ouvre son lien', async () => {
      const { el, click } = render(many(1), [alert('S'), alert('P', { isMine: false, myScore: null, myRank: null })], 'groups');
      await click('tab-groups');
      const links = el.querySelectorAll<HTMLElement>('[data-testid="group-row-open"]');

      expect(links[0].tagName).toBe('A');
      expect(links[0].getAttribute('href')).toBe('/p/P');
      links[1].click();
      expect(sheets).toEqual([{ code: 'S', groupId: 1, groupName: 'Les Bleus', title: 'Soirée 90s' }]);
    });

    it('du neuf (un joueur de plus) allume la puce, et l\'ouvrir l\'éteint', async () => {
      const { el, click, settle } = render(many(1), [alert('S', { playedCount: 3 })], 'playlists', JSON.stringify({ 'S:1': { played: 2, ended: false } }));
      await settle();
      expect(el.querySelector('[data-testid="tab-groups-new"]')).not.toBeNull();

      await click('tab-groups');

      expect(el.querySelector('[data-testid="tab-groups-new"]')).toBeNull();
      expect(el.querySelector('[data-testid="group-row-new"]')).not.toBeNull();
    });
  });

  it('montre une préparation au-dessus des autres ; ✕ la retire et la page relit', async () => {
    const { fixture, el, click } = render([make(1)]);
    const changed = vi.fn();
    fixture.componentInstance.importsChanged.subscribe(changed);
    fixture.componentRef.setInput('imports', [IMPORT]);
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="import-title"]')?.textContent).toContain('Sons du week-end');
    await click('import-remove');

    expect(api.calls).toContain('deleteImport:i1');
    expect(changed).toHaveBeenCalled();
  });

  it('↻ relance une préparation en échec', async () => {
    const { fixture, click } = render([]);
    fixture.componentRef.setInput('imports', [{ ...IMPORT, status: 'failed', errorCode: 'playlists.spotify_unavailable' }]);
    fixture.detectChanges();

    await click('import-retry');

    expect(api.calls).toContain(`import:${IMPORT.link}`);
  });
});
