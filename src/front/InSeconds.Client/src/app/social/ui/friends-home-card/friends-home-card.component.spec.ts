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

  it('défi à faire : le groupe, combien ont joué et une pastille par membre, aucun score', () => {
    const element = render({
      kind: 'pending', groupId: 4, name: 'Potes', played: 2, total: 3,
      members: [{ pseudo: 'Léa', isMe: false, played: true }, { pseudo: 'Théo', isMe: false, played: true }, { pseudo: 'Moi', isMe: true, played: false }],
    });

    expect(one(element, 'friends-card-title')?.textContent?.trim()).toBe('Potes');
    expect(one(element, 'friends-card-title')?.classList.contains('sr-only')).toBe(false);
    expect(one(element, 'friends-card-played')?.textContent?.trim()).toBe('social.home.playedTwo');
    const members = all(element, 'friends-card-member');
    expect(members.map(member => member.dataset['played'])).toEqual(['true', 'true', 'false']);
    expect(members[2].dataset['me']).toBe('true');
    expect(all(element, 'friends-card-score')).toHaveLength(0);
    expect(one(element, 'friends-card-ranking')?.getAttribute('href')).toBe('/ranking?group=4');
  });

  it("défi à faire, seul dans le groupe : l'invitation à inviter, sans pastilles", () => {
    const element = render({ kind: 'pending', groupId: 4, name: 'Potes', played: 0, total: 1, members: [{ pseudo: 'Moi', isMe: true, played: false }] });

    expect(one(element, 'friends-card-played')?.textContent?.trim()).toBe('social.home.alone');
    expect(one(element, 'friends-card-members')).toBeNull();
  });

  it("défi à faire, personne n'a encore joué", () => {
    const element = render({
      kind: 'pending', groupId: 4, name: 'Potes', played: 0, total: 2,
      members: [{ pseudo: 'Moi', isMe: true, played: false }, { pseudo: 'Léa', isMe: false, played: false }],
    });

    expect(one(element, 'friends-card-played')?.textContent?.trim()).toBe('social.scores.playedNone');
  });

  it("défi fait : le haut du classement, la ligne du joueur marquée, et le lien « Classement du jour » en bas", () => {
    const element = render({
      kind: 'revealed', groupId: 4, name: 'Potes',
      top: [{ rank: 1, pseudo: 'Théo', isMe: false, played: true, score: 1910 }, { rank: 2, pseudo: 'Moi', isMe: true, played: true, score: 1380 }],
    });

    expect(one(element, 'friends-card-title')?.textContent?.trim()).toBe('Potes');
    expect(one(element, 'friends-card-day')).toBeNull();
    expect(one(element, 'friends-card-ranking')?.textContent).toContain('social.home.seeRankingToday');
    expect(one(element, 'friends-card-ranking')?.getAttribute('href')).toBe('/ranking?group=4&period=today');
    const rows = all(element, 'friends-card-row');
    expect(rows).toHaveLength(2);
    expect(rows[1].dataset['me']).toBe('true');
    expect(all(element, 'friends-card-score').map(score => score.textContent?.trim())).toEqual([
      new Intl.NumberFormat('fr').format(1910), new Intl.NumberFormat('fr').format(1380),
    ]);
    expect(one(element, 'friends-card-members')).toBeNull();
  });

  it("défi fait mais personne de classé (abandon sans score) : une phrase plutôt qu'une liste vide", () => {
    const element = render({ kind: 'revealed', groupId: 4, name: 'Potes', top: [] });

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

    it('une pastille par groupe, celui qu\'on regarde marqué ; toucher une autre la signale', () => {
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

    it('le lien du classement : « Voir le groupe » avant le défi, « Classement du jour » après', () => {
      const element = renderWith(pending, groups).nativeElement as HTMLElement;
      expect(one(element, 'friends-card-ranking')?.textContent).toContain('social.home.seeGroup');

      TestBed.resetTestingModule();
      const revealed = renderWith({ kind: 'revealed', groupId: 4, name: 'Potes', top: [] }, groups).nativeElement as HTMLElement;
      expect(one(revealed, 'friends-card-ranking')?.textContent).toContain('social.home.seeRankingToday');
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

    it('la pastille « + » : un lien en pointillé à la fin de la rangée des groupes, seulement sous le maximum', () => {
      TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
      const fixture = TestBed.createComponent(FriendsHomeCardComponent);
      fixture.componentRef.setInput('view', pending);
      fixture.componentRef.setInput('groups', groups.slice(0, 1));
      fixture.componentRef.setInput('canCreate', true);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;

      // Même avec un seul groupe, la rangée est là pour porter le « + ».
      const create = one(element, 'friends-card-new-group');
      expect(create?.getAttribute('href')).toBe('/ranking/new');
      expect(create?.closest('[data-testid="friends-card-groups"]')).not.toBeNull();
      expect(create?.classList).not.toContain('app-button');

      fixture.componentRef.setInput('canCreate', false);
      fixture.detectChanges();
      expect(one(element, 'friends-card-new-group')).toBeNull();
    });

    it("un seul groupe sans pouvoir en créer, un invité ou un compte sans groupe : aucune pastille", () => {
      expect(one(renderWith(pending, groups.slice(0, 1)).nativeElement as HTMLElement, 'friends-card-groups')).toBeNull();
      TestBed.resetTestingModule();
      expect(one(renderWith({ kind: 'no_group' }, groups).nativeElement as HTMLElement, 'friends-card-groups')).toBeNull();
    });
  });

  it("une pastille dit qui a joué au lecteur d'écran, phrase accordée", () => {
    const element = render({
      kind: 'pending', groupId: 4, name: 'Potes', played: 1, total: 2,
      members: [{ pseudo: 'Léa', isMe: false, played: true }, { pseudo: 'Moi', isMe: true, played: false }],
    });

    expect(all(element, 'friends-card-member').map(member => member.querySelector('.sr-only')?.textContent?.trim())).toEqual([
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
      const end = () => one(element, 'friends-card-turn')?.dispatchEvent(new Event('animationend'));
      const pointer = (type: string, x: number) => one(element, 'friends-card')!.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: 10, bubbles: true }));
      return { fixture, element, seen, names, end, pointer };
    }

    it('le groupe regardé est le premier nom ; le trait plein appelle le suivant', () => {
      const { seen, names, end } = renderTurning();

      expect(names()).toEqual(['G7', 'G9', 'G4']);
      end();
      expect(seen.advanced).toEqual([9]);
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

    it('le premier toucher arrête le défilement pour de bon', () => {
      const { fixture, element, seen, pointer, end } = renderTurning();

      pointer('pointerdown', 100);
      pointer('pointerdown', 100);
      fixture.detectChanges();
      end();

      expect(seen.stopped).toBe(1);
      expect(seen.advanced).toEqual([]);
      expect(one(element, 'friends-card-turn')?.classList.contains('turn-fill')).toBe(false);
    });
  });
});
