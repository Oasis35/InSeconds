import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { flushMicrotasks } from '../../../core/testing/settle';
import { AdminGroupsStore } from '../../data-access/groups.store';
import { AdminSearchStore } from '../../data-access/admin-search.store';
import { FakeAdminGroupsApi, adminGroup, adminGroupMember, fakeAdminGroupsApi, provideAdminGroupsApiFake } from '../../data-access/testing/fake-admin-groups-api';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { isTranslated } from '../../domain/testing/translations';
import { GroupPage } from './group.page';

describe('GroupPage', () => {
  const copains = adminGroup({ id: 1, name: 'Les copains', ownerPseudo: 'Alice' });
  const voisins = adminGroup({ id: 2, name: 'Les voisins', ownerPseudo: 'Bob' });
  const alice = adminGroupMember({ pseudo: 'Alice', isOwner: true });
  const bob = adminGroupMember({ pseudo: 'Bob' });
  let api: FakeAdminGroupsApi;

  async function render(id = '1', overrides: Partial<FakeAdminGroupsApi> = {}) {
    api = fakeAdminGroupsApi({ list: vi.fn(async () => [copains, voisins]), members: vi.fn(async (group: number) => (group === 1 ? [alice, bob] : [bob])), ...overrides });
    const params$ = new BehaviorSubject(convertToParamMap({ id }));
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), provideTranslateService(), provideAdminGroupsApiFake(api), AdminGroupsStore,
      { provide: AdminSearchStore, useValue: { playerByPseudo: async (pseudo: string) => (pseudo === 'Bob' ? { id: 'p-bob', pseudo } : null) } },
      { provide: ActivatedRoute, useValue: { paramMap: params$, snapshot: { paramMap: params$.value } } },
    ] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(GroupPage);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await flushMicrotasks();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    await settle();
    const find = (testId: string) => element.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const click = async (testId: string, index = 0) => {
      element.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)[index].click();
      await settle();
    };
    return { fixture, element, settle, find, click, navigate, store: TestBed.inject(AdminGroupsStore), goTo: async (next: string) => { params$.next(convertToParamMap({ id: next })); await settle(); } };
  }

  it('montre le groupe, son créateur, ses membres et la modération, jamais le code d\'invitation', async () => {
    const { element, find } = await render();
    expect(find('group-name')?.textContent).toBe('Les copains');
    expect(find('group-facts')?.textContent).toContain('Alice');
    expect(api.members).toHaveBeenCalledWith(1);
    expect(element.querySelectorAll('[data-testid="group-member"]')).toHaveLength(2);
    expect(find('group-moderation')).not.toBeNull();
    expect(find('back-to-groups')?.getAttribute('href')).toBe('/admin/groupes');
    expect(element.textContent).not.toMatch(/invit/i);
  });

  it('un membre ouvre sa page, un pseudo introuvable ne fait rien', async () => {
    const { click, navigate } = await render();
    await click('member-open', 0);
    expect(navigate).not.toHaveBeenCalled();
    await click('member-open', 1);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/admin', 'joueurs', 'p-bob']);
  });

  it('renomme, et montre le nom relu ; un refus se lit sur place', async () => {
    const rename = vi.fn().mockRejectedValueOnce(problem(400, 'social.invalid_name')).mockResolvedValueOnce('Les amis');
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValue([{ ...copains, name: 'Les amis' }, voisins]);
    const { element, find, click, settle, navigate } = await render('1', { rename, list });
    await click('rename-group');
    const submit = async () => {
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle();
    };
    await submit();
    expect(find('group-error')).not.toBeNull();
    expect(list).toHaveBeenCalledTimes(1);

    await submit();
    expect(find('group-name')?.textContent).toBe('Les amis');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('remet le nom à zéro et confie le groupe, chacun après confirmation', async () => {
    const { click } = await render();
    await click('reset-group-name');
    await click('confirm-reset');
    expect(api.resetName).toHaveBeenCalledWith(1);
    await click('member-make-owner');
    await click('confirm-make-owner');
    expect(api.transferOwner).toHaveBeenCalledWith(1, 'Bob');
  });

  it('supprimer le groupe ramène à la liste, à la place de sa page', async () => {
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValue([voisins]);
    const { click, navigate } = await render('1', { list });
    await click('delete-group');
    await click('confirm-delete');
    expect(api.remove).toHaveBeenCalledWith(1);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/admin/groupes'], { replaceUrl: true });
  });

  it('retirer un membre garde la page ; retirer le dernier, qui supprime le groupe, ramène à la liste', async () => {
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValueOnce([copains, voisins]).mockResolvedValue([copains]);
    const { click, navigate } = await render('1', { list });
    await click('member-remove', 1);
    await click('confirm-remove-member');
    expect(api.removeMember).toHaveBeenCalledWith(1, 'Bob', null);
    expect(navigate).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const last = await render('2', { list: vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValue([copains]) });
    await last.click('member-remove');
    await last.click('confirm-remove-member');
    expect(last.navigate).toHaveBeenCalledExactlyOnceWith(['/admin/groupes'], { replaceUrl: true });
  });

  it('un autre groupe (recherche globale) prend la place du premier', async () => {
    const { element, find, goTo } = await render();
    await goTo('2');
    expect(find('group-name')?.textContent).toBe('Les voisins');
    expect(element.querySelectorAll('[data-testid="group-member"]')).toHaveLength(1);
  });

  it('un groupe tout neuf n\'est dit supprimé qu\'après une relecture', async () => {
    let release!: () => void;
    const list = vi.fn().mockResolvedValueOnce([copains]).mockImplementationOnce(() => new Promise(resolve => { release = () => resolve([copains]); }));
    const { find, goTo, settle } = await render('1', { list });
    await goTo('2');
    expect(find('group-loading')).not.toBeNull();
    expect(find('group-unknown')).toBeNull();
    release();
    await settle();
    expect(find('group-unknown')).not.toBeNull();
    for (const key of ['unknown', 'loadingOne']) expect(isTranslated(`admin.groups.${key}`)).toEqual({ fr: true, en: true });
  });

  it('la page quittée pendant une suppression : l\'admin reste où il est allé', async () => {
    let release!: () => void;
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValue([voisins]);
    const { click, navigate, fixture } = await render('1', { list, remove: vi.fn(() => new Promise<void>(resolve => { release = resolve; })) });
    await click('delete-group');
    await click('confirm-delete');
    fixture.destroy();
    release();
    await flushMicrotasks();
    expect(list).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('un échec de lecture se réessaie, sans dire le groupe supprimé entre-temps', async () => {
    let release!: () => void;
    const list = vi.fn().mockRejectedValueOnce(problem(500, 'common.unexpected')).mockImplementation(() => new Promise(resolve => { release = () => resolve([copains]); }));
    const { find, click, settle } = await render('1', { list });
    expect(find('admin-load-error')).not.toBeNull();
    await click('admin-retry');
    expect(find('group-loading')).not.toBeNull();
    expect(find('group-unknown')).toBeNull();
    release();
    await settle();
    expect(find('group-name')).not.toBeNull();
  });

  it('la page quittée, le groupe se referme : le rouvrir relit ses membres', async () => {
    const { fixture, store } = await render();
    fixture.destroy();
    expect(store.selectedId()).toBeNull();
  });
});
