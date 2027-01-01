import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { FriendsCardView } from '../../domain/friends-card';
import { FriendsHomeCardComponent } from './friends-home-card.component';

describe('FriendsHomeCardComponent', () => {
  function render(view: FriendsCardView): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(FriendsHomeCardComponent);
    fixture.componentRef.setInput('view', view);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const all = (element: HTMLElement, id: string) => [...element.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const one = (element: HTMLElement, id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('qui a joué s\'accorde : un, deux, « 1 autre » à trois, « autres » au-delà', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(FriendsHomeCardComponent);
    const key = (count: number) => {
      const members = Array.from({ length: count }, (_, i) => ({ pseudo: `J${i}`, isMe: false, played: true }));
      fixture.componentRef.setInput('view', { kind: 'pending', groupId: 1, name: 'Potes', played: count, total: count + 1, members: [...members, { pseudo: 'Moi', isMe: true, played: false }] });
      fixture.detectChanges();
      return one(fixture.nativeElement as HTMLElement, 'friends-card-played')?.textContent?.trim();
    };

    expect([1, 2, 3, 4].map(key)).toEqual(['social.home.playedOne', 'social.home.playedTwo', 'social.home.playedOneMore', 'social.home.playedMany']);
  });

  it('la pastille « Nouveau » seulement si on la demande, pour un compte sans groupe', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(FriendsHomeCardComponent);
    fixture.componentRef.setInput('view', { kind: 'no_group' });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(one(element, 'friends-card-new')).toBeNull();

    fixture.componentRef.setInput('showNew', true);
    fixture.detectChanges();
    expect(one(element, 'friends-card-new')).not.toBeNull();
  });

  it('un compte sans groupe : « Créer un groupe »', () => {
    const element = render({ kind: 'no_group' });

    expect(one(element, 'friends-card-create')?.getAttribute('href')).toBe('/ranking/new');
    expect(one(element, 'friends-card-login')).toBeNull();
  });

  it('défi à faire : le groupe, combien ont joué et une ligne par membre, « ? ? ? » à la place du score', () => {
    const element = render({
      kind: 'pending', groupId: 4, name: 'Potes', played: 2, total: 3,
      members: [{ pseudo: 'Léa', isMe: false, played: true }, { pseudo: 'Théo', isMe: false, played: true }, { pseudo: 'Moi', isMe: true, played: false }],
    });

    expect(one(element, 'friends-card-title')?.textContent?.trim()).toBe('Potes');
    expect(one(element, 'friends-card-title')?.classList.contains('sr-only')).toBe(false);
    expect(one(element, 'friends-card-played')?.textContent?.trim()).toBe('social.home.playedTwo');
    const members = all(element, 'friends-card-row');
    expect(members.map(member => member.dataset['played'])).toEqual(['true', 'true', 'false']);
    expect(members[2].dataset['me']).toBe('true');
    expect(all(element, 'friends-card-score')).toHaveLength(0);
    expect(all(element, 'friends-card-hidden-score').map(score => score.textContent?.trim())).toEqual(['? ? ?', '? ? ?', '–']);
    expect(one(element, 'friends-card-ranking')?.getAttribute('href')).toBe('/ranking?group=4');
  });

  it("défi à faire, seul dans le groupe : sa ligne, « Inviter » dessous", () => {
    const element = render({ kind: 'pending', groupId: 4, name: 'Potes', played: 0, total: 1, members: [{ pseudo: 'Moi', isMe: true, played: false }] });

    expect(one(element, 'friends-card-played')?.textContent?.trim()).toBe('social.home.alone');
    expect(all(element, 'friends-card-row')).toHaveLength(1);
    expect(one(element, 'friends-card-invite')).not.toBeNull();
  });

  it("défi à faire, personne n'a encore joué", () => {
    const element = render({
      kind: 'pending', groupId: 4, name: 'Potes', played: 0, total: 2,
      members: [{ pseudo: 'Moi', isMe: true, played: false }, { pseudo: 'Léa', isMe: false, played: false }],
    });

    expect(one(element, 'friends-card-played')?.textContent?.trim()).toBe('social.scores.playedNone');
  });

  it('la petite tuile dit combien ont joué, à l\'œil et au lecteur d\'écran', () => {
    const element = render({
      kind: 'pending', groupId: 4, name: 'Potes', played: 2, total: 5,
      members: [{ pseudo: 'Moi', isMe: true, played: false }, { pseudo: 'Léa', isMe: false, played: true }],
    });

    expect(one(element, 'friends-card-tile')?.textContent).toContain('2/5');
    expect(one(element, 'friends-card-tile')?.getAttribute('aria-label')).toBe('social.scores.playedCount');
  });

  it('défi à faire : trois lignes au plus, « Inviter » seulement quand il en manque une', () => {
    const crew = (count: number): FriendsCardView => ({
      kind: 'pending', groupId: 4, name: 'Potes', played: 0, total: count,
      members: Array.from({ length: count }, (_, i) => ({ pseudo: `J${i}`, isMe: i === 0, played: false })),
    });

    const two = render(crew(2));
    expect(all(two, 'friends-card-row')).toHaveLength(2);
    expect(one(two, 'friends-card-invite')).not.toBeNull();
    TestBed.resetTestingModule();
    const seven = render(crew(7));
    expect(all(seven, 'friends-card-row')).toHaveLength(3);
    expect(one(seven, 'friends-card-invite')).toBeNull();
    const followed = vi.spyOn(one(seven, 'friends-card-ranking') as HTMLAnchorElement, 'click').mockImplementation(() => undefined);
    one(seven, 'friends-card-open')?.click();
    expect(followed).toHaveBeenCalledTimes(1);
  });

  it('défi fait : « Inviter » seulement quand il reste une ligne, donc sous trois membres', () => {
    const top = [{ rank: 1, pseudo: 'Moi', isMe: true, played: true, score: 1910 }];
    const crew = (total: number): FriendsCardView => ({ kind: 'revealed', groupId: 4, name: 'Potes', played: 1, total, members: [], top });

    expect(one(render(crew(2)), 'friends-card-invite')).not.toBeNull();
    TestBed.resetTestingModule();
    expect(one(render(crew(3)), 'friends-card-invite')).toBeNull();
  });

  it("défi fait : le haut du classement, la ligne du joueur marquée, et le podium vers le classement du jour", () => {
    const element = render({
      kind: 'revealed', groupId: 4, name: 'Potes', played: 2, total: 2, members: [],
      top: [{ rank: 1, pseudo: 'Théo', isMe: false, played: true, score: 1910 }, { rank: 2, pseudo: 'Moi', isMe: true, played: true, score: 1380 }],
    });

    expect(one(element, 'friends-card-title')?.textContent?.trim()).toBe('Potes');
    expect(one(element, 'friends-card-day')).toBeNull();
    expect(one(element, 'friends-card-ranking')?.getAttribute('aria-label')).toBe('social.home.seeRankingToday');
    expect(one(element, 'friends-card-ranking')?.getAttribute('href')).toBe('/ranking?group=4&period=today');
    const rows = all(element, 'friends-card-row');
    expect(rows).toHaveLength(2);
    expect(rows[1].dataset['me']).toBe('true');
    expect(all(element, 'friends-card-score').map(score => score.textContent?.trim())).toEqual([
      new Intl.NumberFormat('fr').format(1910), new Intl.NumberFormat('fr').format(1380),
    ]);
    expect(all(element, 'friends-card-hidden-score')).toHaveLength(0);
  });

  it("défi fait mais personne de classé (abandon sans score) : une phrase plutôt qu'une liste vide", () => {
    const element = render({ kind: 'revealed', groupId: 4, name: 'Potes', played: 1, total: 2, members: [], top: [] });

    expect(one(element, 'friends-card-nobody')?.textContent?.trim()).toBe('social.home.nobodyFinished');
    expect(one(element, 'friends-card-top')).toBeNull();
  });

  describe('plusieurs groupes', () => {
    const pending: FriendsCardView = {
      kind: 'pending', groupId: 4, name: 'Potes', played: 0, total: 2,
      members: [{ pseudo: 'Moi', isMe: true, played: false }, { pseudo: 'Léa', isMe: false, played: false }],
    };
    const groups = [
      { id: 4, name: 'Potes', inviteCode: 'A', memberCount: 2, maxMembers: 15, isOwner: true },
      { id: 7, name: 'Famille', inviteCode: 'B', memberCount: 2, maxMembers: 15, isOwner: false },
    ];

    function renderWith(view: FriendsCardView, list: typeof groups) {
      TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
      const fixture = TestBed.createComponent(FriendsHomeCardComponent);
      fixture.componentRef.setInput('view', view);
      fixture.componentRef.setInput('groups', list);
      fixture.detectChanges();
      return fixture;
    }

    it('un nom par groupe, celui qu\'on regarde marqué ; toucher une autre la signale', () => {
      const fixture = renderWith(pending, groups);
      const element = fixture.nativeElement as HTMLElement;
      const chosen: number[] = [];
      fixture.componentInstance.groupSelected.subscribe(id => chosen.push(id));

      expect(all(element, 'friends-card-groups')).toHaveLength(1);
      expect(one(element, 'friends-card-group-4')?.getAttribute('aria-pressed')).toBe('true');
      expect(one(element, 'friends-card-group-7')?.getAttribute('aria-pressed')).toBe('false');
      one(element, 'friends-card-group-7')?.click();
      expect(chosen).toEqual([7]);
    });

    it('le podium : « Voir le groupe » avant le défi, « Classement du jour » après', () => {
      const element = renderWith(pending, groups).nativeElement as HTMLElement;
      expect(one(element, 'friends-card-ranking')?.getAttribute('aria-label')).toBe('social.home.seeGroup');

      TestBed.resetTestingModule();
      const revealed = renderWith({ kind: 'revealed', groupId: 4, name: 'Potes', played: 1, total: 2, members: [], top: [] }, groups).nativeElement as HTMLElement;
      expect(one(revealed, 'friends-card-ranking')?.getAttribute('aria-label')).toBe('social.home.seeRankingToday');
    });

    it("« Inviter » : un bouton qui signale le groupe en cours, et dit l'état du partage", () => {
      const fixture = renderWith(pending, groups);
      const element = fixture.nativeElement as HTMLElement;
      const invited: number[] = [];
      fixture.componentInstance.invite.subscribe(id => invited.push(id));

      const invite = one(element, 'friends-card-invite');
      expect(invite?.tagName).toBe('BUTTON');
      expect(invite?.textContent).toContain('social.home.invite');
      invite?.click();
      expect(invited).toEqual([4]);

      fixture.componentRef.setInput('inviteState', 'copied');
      fixture.detectChanges();
      expect(one(element, 'friends-card-invite')?.textContent).toContain('social.invite.copied');
    });

    it("pas d'invitation pour un compte sans groupe", () => {
      expect(one(render({ kind: 'no_group' }), 'friends-card-invite')).toBeNull();
    });

    it("un seul groupe ou un compte sans groupe : pas de rangée de noms", () => {
      expect(one(renderWith(pending, groups.slice(0, 1)).nativeElement as HTMLElement, 'friends-card-groups')).toBeNull();
      TestBed.resetTestingModule();
      expect(one(renderWith({ kind: 'no_group' }, groups).nativeElement as HTMLElement, 'friends-card-groups')).toBeNull();
    });
  });

  it("une ligne sans score dit qui a joué au lecteur d'écran, phrase accordée", () => {
    const element = render({
      kind: 'pending', groupId: 4, name: 'Potes', played: 1, total: 2,
      members: [{ pseudo: 'Léa', isMe: false, played: true }, { pseudo: 'Moi', isMe: true, played: false }],
    });

    expect(all(element, 'friends-card-row').map(member => member.querySelector('.sr-only')?.textContent?.trim())).toEqual([
      'social.home.memberPlayed', 'social.home.meWaiting',
    ]);
  });

  describe('le défilement des groupes', () => {
    const pending: FriendsCardView = { kind: 'pending', groupId: 7, name: 'Famille', played: 0, total: 2, members: [] };
    const groups = [4, 7, 9].map(id => ({ id, name: `G${id}`, inviteCode: 'A', memberCount: 2, maxMembers: 15, isOwner: true }));

    function renderTurning() {
      TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
      const fixture = TestBed.createComponent(FriendsHomeCardComponent);
      fixture.componentRef.setInput('view', pending);
      fixture.componentRef.setInput('groups', groups);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const seen = { advanced: [] as number[], chosen: [] as number[], stopped: 0 };
      fixture.componentInstance.autoAdvanced.subscribe(id => seen.advanced.push(id));
      fixture.componentInstance.groupSelected.subscribe(id => seen.chosen.push(id));
      fixture.componentInstance.stopped.subscribe(() => seen.stopped++);
      const names = () => all(element, 'friends-card-groups').flatMap(row => [...row.querySelectorAll('button')].map(b => b.textContent?.trim()));
      const end = () => one(element, 'group-line-fill')?.dispatchEvent(new Event('animationend'));
      const pointer = (type: string, x: number) => one(element, 'friends-card')!.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 10, bubbles: true }));
      return { fixture, element, seen, names, end, pointer };
    }

    it('les noms gardent leur ordre ; le trait plein appelle le suivant, en boucle', () => {
      const { fixture, seen, names, end } = renderTurning();

      expect(names()).toEqual(['G4', 'G7', 'G9']);
      end();
      fixture.componentRef.setInput('view', { ...pending, groupId: 9, name: 'G9' });
      fixture.detectChanges();
      expect(names()).toEqual(['G4', 'G7', 'G9']);
      end();
      expect(seen.advanced).toEqual([9, 4]);
      expect(seen.chosen).toEqual([]);
    });

    it('un balayage choisit le groupe voisin, dans les deux sens', () => {
      const { seen, pointer } = renderTurning();

      pointer('pointerdown', 200);
      pointer('pointerup', 100);
      pointer('pointerdown', 100);
      pointer('pointerup', 200);
      pointer('pointerdown', 100);
      pointer('pointerup', 120);

      expect(seen.chosen).toEqual([9, 4]);
    });

    it('toucher la liste ouvre le classement, un balayage dessus change seulement de groupe', () => {
      const { fixture, element, seen, pointer } = renderTurning();
      fixture.componentRef.setInput('view', { kind: 'revealed', groupId: 7, name: 'G7', played: 1, total: 4, members: [], top: [{ rank: 1, pseudo: 'Moi', isMe: true, played: true, score: 900 }] });
      fixture.detectChanges();
      const followed = vi.spyOn(one(element, 'friends-card-ranking') as HTMLAnchorElement, 'click').mockImplementation(() => undefined);
      const tap = (detail: number) => one(element, 'friends-card-open')?.dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));

      pointer('pointerdown', 200);
      pointer('pointerup', 100);
      tap(1);
      expect(seen.chosen).toEqual([9]);
      expect(followed).not.toHaveBeenCalled();
      // Au clavier juste après le balayage : le classement s'ouvre.
      tap(0);
      expect(followed).toHaveBeenCalledTimes(1);

      pointer('pointerdown', 100);
      pointer('pointerup', 100);
      tap(1);
      expect(followed).toHaveBeenCalledTimes(2);
    });

    it('le premier toucher arrête le défilement pour de bon', () => {
      const { fixture, element, seen, pointer, end } = renderTurning();

      pointer('pointerdown', 100);
      pointer('pointerdown', 100);
      fixture.detectChanges();
      end();

      expect(seen.stopped).toBe(1);
      expect(seen.advanced).toEqual([]);
      expect(one(element, 'group-line-fill')?.classList.contains('turn-fill')).toBe(false);
    });
  });

  describe('la ligne du joueur monte après son défi', () => {
    const entry = (pseudo: string, rank: number, isMe = false) => ({ pseudo, isMe, played: true, rank, score: 3000 - rank });
    const view = (...top: ReturnType<typeof entry>[]): FriendsCardView => ({ kind: 'revealed', groupId: 1, name: 'Potes', played: top.length, total: top.length, members: top, top }) as FriendsCardView;
    const moved = (shown: FriendsCardView) => {
      TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
      const fixture = TestBed.createComponent(FriendsHomeCardComponent);
      fixture.componentRef.setInput('view', shown);
      fixture.detectChanges();
      fixture.componentInstance.climb();
      return all(fixture.nativeElement as HTMLElement, 'friends-card-row').map(row => row.style.transform !== '');
    };

    it('deuxième sur trois : elle part du bas, celle qu\'elle dépasse descend', () => {
      expect(moved(view(entry('Léa', 1), entry('Moi', 2, true), entry('Tom', 3)))).toEqual([false, true, true]);
    });

    it.each([[false, 1], [true, 0]])('la carte vient à l\'écran, sauf si le joueur a déjà touché la page (%s)', async (touched, times) => {
      const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
      moved(view(entry('Moi', 1, true), entry('Tom', 2)));
      if (touched) window.dispatchEvent(new Event('pointerdown'));
      await new Promise(resolve => setTimeout(resolve, 1400));
      // Les cartes des tests d'avant, sorties de la page, finissent aussi leur montée.
      expect(scroll.mock.contexts.filter(card => (card as HTMLElement).isConnected)).toHaveLength(times);
      scroll.mockRestore();
    });

    it('dernier, seul, ou classement pas encore là : rien ne bouge', () => {
      expect(moved(view(entry('Léa', 1), entry('Moi', 2, true)))).toEqual([false, false]);
      TestBed.resetTestingModule();
      expect(moved(view(entry('Moi', 1, true)))).toEqual([false]);
      TestBed.resetTestingModule();
      expect(moved({ kind: 'pending', groupId: 1, name: 'Potes', played: 1, total: 2, members: [{ pseudo: 'Moi', isMe: true, played: true }, { pseudo: 'Léa', isMe: false, played: false }] })).toEqual([false, false]);
    });
  });
});
