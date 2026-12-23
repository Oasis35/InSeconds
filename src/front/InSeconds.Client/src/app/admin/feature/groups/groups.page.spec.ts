import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { FakeAdminGroupsApi, adminGroup, adminGroupMember, fakeAdminGroupsApi, provideAdminGroupsApiFake } from '../../data-access/testing/fake-admin-groups-api';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { AdminGroup } from '../../domain/admin-group';
import { AdminSearchStore } from '../../data-access/admin-search.store';
import { GroupsPage } from './groups.page';

describe('GroupsPage', () => {
  const copains = adminGroup({ id: 1 });
  const voisins = adminGroup({ id: 2, name: 'Les voisins', ownerPseudo: 'Bob' });

  let api: FakeAdminGroupsApi;
  const playerByPseudo = vi.fn(async (pseudo: string) => (pseudo === 'Bob' ? { id: 'p-bob', pseudo: 'Bob' } : null));
  let router: { navigate: ReturnType<typeof vi.fn> };
  let location: { back: ReturnType<typeof vi.fn> };
  let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  async function render(options: { groups?: AdminGroup[]; api?: Partial<FakeAdminGroupsApi>; wide?: boolean; query?: Record<string, string> } = {}) {
    api = fakeAdminGroupsApi({ list: vi.fn(async () => options.groups ?? [copains, voisins]), ...options.api });
    // Le routeur de test applique `?groupe=` à l'adresse, comme le vrai : la page le relit par `queryParamMap`.
    const query = new Map(Object.entries(options.query ?? {}));
    params$ = new BehaviorSubject(convertToParamMap(options.query ?? {}));
    router = {
      navigate: vi.fn(async (_commands: unknown, extras: { queryParams?: Record<string, unknown> }) => {
        if (extras.queryParams && 'groupe' in extras.queryParams) {
          const value = extras.queryParams['groupe'];
          if (value === null) query.delete('groupe'); else query.set('groupe', String(value));
          params$.next(convertToParamMap(Object.fromEntries(query)));
        }
        return true;
      }),
    };
    location = { back: vi.fn(() => { query.delete('groupe'); params$.next(convertToParamMap(Object.fromEntries(query))); }) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideAdminGroupsApiFake(api), { provide: AdminSearchStore, useValue: { playerByPseudo } }, { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
        { provide: Router, useValue: router }, { provide: Location, useValue: location },
        { provide: ActivatedRoute, useValue: { queryParamMap: params$, snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) } } },
      ],
    });
    const fixture = TestBed.createComponent(GroupsPage);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const rows = () => element.querySelectorAll('[data-testid="admin-group"]');
    /** Ouvre la feuille du groupe `index` par son nom, comme au clic : la modération ne se montre qu'ainsi. */
    const open = async (index: number) => {
      (rows()[index].querySelector('[data-testid="open-group"]') as HTMLElement).click();
      await settle();
    };
    const inSheet = (testId: string) => element.querySelector(`app-admin-detail [data-testid="${testId}"]`) as HTMLElement | null;
    return { fixture, element, settle, rows, open, inSheet };
  }

  it('charge la liste à l\'ouverture et montre une ligne par groupe', async () => {
    const { rows, element } = await render();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('Les copains');
    expect(element.querySelector('[data-testid="groups-count"]')?.textContent).toContain('2');
  });

  it('pendant le chargement : un état de chargement, ni compte ni état vide', async () => {
    let release!: () => void;
    const { element, settle } = await render({ api: { list: vi.fn(() => new Promise(resolve => { release = () => resolve([copains]); })) } });
    expect(element.querySelector('[data-testid="groups-loading"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="groups-count"]')).toBeNull();
    expect(element.querySelector('[data-testid="admin-empty-state"]')).toBeNull();

    release();
    await settle();
    expect(element.querySelector('[data-testid="groups-loading"]')).toBeNull();
    expect(element.querySelector('[data-testid="groups-count"]')?.textContent).toContain('1');
  });

  it('affiche l\'état vide, sans compte', async () => {
    const { element } = await render({ groups: [] });
    expect(element.querySelector('[data-testid="admin-empty-state"]')?.textContent).toContain('admin.groups.empty');
    expect(element.querySelector('[data-testid="groups-count"]')).toBeNull();
  });

  it('affiche l\'erreur de chargement avec « Réessayer », qui relit la liste', async () => {
    const list = vi.fn().mockRejectedValueOnce(problem(500, 'common.unexpected')).mockResolvedValueOnce([copains, voisins]);
    const { element, settle, rows } = await render({ api: { list } });
    expect(element.querySelector('[data-testid="admin-load-error"] [role="alert"]')).not.toBeNull();
    expect(rows()).toHaveLength(0);

    (element.querySelector('[data-testid="admin-retry"]') as HTMLButtonElement).click();
    await settle();

    expect(list).toHaveBeenCalledTimes(2);
    expect(element.querySelector('[data-testid="admin-load-error"]')).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it('filtre par nom ou par créateur, et sans résultat propose d\'effacer le filtre', async () => {
    const { element, settle, rows } = await render();
    const input = element.querySelector('#groups-filter-text') as HTMLInputElement;
    input.value = 'bob';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Les voisins');

    input.value = 'zzz';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(element.querySelector('[data-testid="admin-empty-state"]')?.textContent).toContain('admin.groups.noMatch');

    (element.querySelector('[data-testid="admin-empty-action"]') as HTMLButtonElement).click();
    await settle();
    expect(rows()).toHaveLength(2);
    expect(input.value).toBe('');
  });

  it('ne montre aucune feuille ni modération tant qu\'aucun groupe n\'est ouvert', async () => {
    const { element } = await render();
    expect(element.querySelector('app-admin-detail')).toBeNull();
    for (const id of ['rename-group', 'reset-group-name', 'delete-group']) expect(element.querySelector(`[data-testid="${id}"]`)).toBeNull();
    expect(api.members).not.toHaveBeenCalled();
  });

  describe('feuille de détail', () => {
    it('s\'ouvre sur un groupe, lit ses membres et pose son identifiant dans l\'adresse', async () => {
      const { inSheet, open, element } = await render({ api: { members: vi.fn(async () => [adminGroupMember({ pseudo: 'Alice', isOwner: true }), adminGroupMember({ pseudo: 'Bob' })]) } });
      await open(0);

      expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { groupe: '1' }, replaceUrl: false }));
      expect(api.members).toHaveBeenCalledWith(1);
      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Les copains');
      expect(element.querySelectorAll('app-admin-detail [data-testid="group-member"]')).toHaveLength(2);
      expect(inSheet('rename-group')).not.toBeNull();
    });

    it('un membre ouvre sa fiche dans la page Joueurs (l\'adresse s\'empile), un pseudo introuvable ne fait rien', async () => {
      const { element, open, settle } = await render({ api: { members: vi.fn(async () => [adminGroupMember({ pseudo: 'Bob' }), adminGroupMember({ pseudo: 'Zoe' })]) } });
      await open(0);
      const names = element.querySelectorAll<HTMLElement>('app-admin-detail [data-testid="member-open"]');

      names[1].click();
      await settle();
      expect(router.navigate).not.toHaveBeenCalledWith(['/admin', 'joueurs'], expect.anything());

      names[0].click();
      await settle();
      expect(router.navigate).toHaveBeenCalledWith(['/admin', 'joueurs'], { queryParams: { joueur: 'p-bob' } });
    });

    it('s\'ouvre depuis un lien (`?groupe=`) sans clic', async () => {
      const { element } = await render({ query: { groupe: '2' } });
      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Les voisins');
      expect(api.members).toHaveBeenCalledWith(2);
    });

    it('passer d\'un groupe à l\'autre remplace l\'adresse, un seul groupe est ouvert', async () => {
      const { element, open } = await render({
        api: { members: vi.fn(async (id: number) => (id === 1 ? [adminGroupMember({ pseudo: 'Alice', isOwner: true })] : [adminGroupMember({ pseudo: 'Carol' })])) },
      });
      await open(0);
      await open(1);

      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { groupe: '2' }, replaceUrl: true }));
      expect(element.querySelectorAll('app-admin-detail')).toHaveLength(1);
      expect(element.querySelector('app-admin-detail')?.textContent).toContain('Carol');
    });

    it('la croix revient en arrière quand la page a ouvert la feuille, et la referme', async () => {
      const { element, settle, open } = await render();
      await open(0);

      (element.querySelector('[data-testid="admin-detail-close"]') as HTMLButtonElement).click();
      await settle();

      expect(location.back).toHaveBeenCalledTimes(1);
      expect(element.querySelector('app-admin-detail')).toBeNull();
    });

    it('un identifiant inconnu (groupe supprimé, lien périmé) referme la feuille', async () => {
      const { element, settle } = await render({ query: { groupe: '99' } });
      await settle();
      expect(element.querySelector('app-admin-detail')).toBeNull();
      expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { groupe: null } }));
    });

    it('sur PC la feuille est une colonne à droite de la liste, qui reste visible', async () => {
      const { element, open } = await render();
      const columns = (element.querySelector('[data-testid="admin-groups-page"]') as HTMLElement).parentElement!;
      expect(columns.classList).not.toContain('lg:grid-cols-2');

      await open(0);

      expect(columns.classList).toContain('lg:grid-cols-2');
      const sheet = columns.querySelector('app-admin-detail [role="complementary"]') as HTMLElement;
      expect(sheet).not.toBeNull();
      expect(sheet.classList).not.toContain('fixed');
      expect(element.querySelectorAll('[data-testid="admin-group"]')).toHaveLength(2);
    });

    it('sur téléphone, la feuille est un dialogue plein écran', async () => {
      const { element, open } = await render({ wide: false });
      await open(0);
      const sheet = element.querySelector('[data-testid="admin-detail"]') as HTMLElement;
      expect(sheet.getAttribute('role')).toBe('dialog');
      expect(sheet.getAttribute('aria-modal')).toBe('true');
      expect((element.querySelector('[data-testid="admin-detail"]') as HTMLElement).textContent).toContain('admin.groups.moderationTitle');
    });
  });

  describe('modération', () => {
    it('supprime un groupe après confirmation, puis relit la liste : la feuille se referme', async () => {
      const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValueOnce([voisins]);
      const { element, settle, rows, open, inSheet } = await render({ api: { list } });
      await open(0);
      inSheet('delete-group')!.click();
      await settle();
      (element.querySelector('[data-testid="confirm-delete"]') as HTMLElement).click();
      await settle();

      expect(api.remove).toHaveBeenCalledWith(1);
      expect(list).toHaveBeenCalledTimes(2);
      expect(rows()).toHaveLength(1);
      expect(element.querySelector('app-admin-detail')).toBeNull();
    });

    it('renomme un groupe, relit, et montre le refus de l\'API dans la feuille', async () => {
      const { element, settle, open, inSheet } = await render({ api: { rename: vi.fn(() => Promise.reject(problem(400, 'social.invalid_name'))) } });
      await open(0);
      inSheet('rename-group')!.click();
      await settle();
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle();
      expect(api.rename).toHaveBeenCalledWith(1, 'Les copains');
      expect(inSheet('group-error')).not.toBeNull();
      expect(api.list).toHaveBeenCalledTimes(1);
    });

    it('renomme un groupe : le nouveau nom vient de la liste relue, dans la liste et le titre de la feuille', async () => {
      const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValueOnce([adminGroup({ id: 1, name: 'Les amis' }), voisins]);
      const { element, settle, rows, open, inSheet } = await render({ api: { list } });
      await open(0);
      inSheet('rename-group')!.click();
      await settle();
      const input = element.querySelector('app-admin-detail input') as HTMLInputElement;
      input.value = 'Les amis';
      input.dispatchEvent(new Event('input'));
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle();

      expect(api.rename).toHaveBeenCalledWith(1, 'Les amis');
      expect(rows()[0].textContent).toContain('Les amis');
      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Les amis');
    });

    it('remet un nom à zéro après confirmation et montre le nom relu', async () => {
      const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValueOnce([copains, adminGroup({ id: 2, name: 'Groupe 2', ownerPseudo: 'Bob' })]);
      const { element, settle, rows, open, inSheet } = await render({ api: { list } });
      await open(1);
      inSheet('reset-group-name')!.click();
      await settle();
      (element.querySelector('[data-testid="confirm-reset"]') as HTMLElement).click();
      await settle();
      expect(api.resetName).toHaveBeenCalledWith(2);
      expect(rows()[1].textContent).toContain('Groupe 2');
    });
  });
});
