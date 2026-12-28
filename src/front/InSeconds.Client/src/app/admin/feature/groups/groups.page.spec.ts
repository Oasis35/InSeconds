import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { FakeAdminGroupsApi, adminGroup, fakeAdminGroupsApi, provideAdminGroupsApiFake } from '../../data-access/testing/fake-admin-groups-api';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { AdminGroup } from '../../domain/admin-group';
import { AdminGroupsStore } from '../../data-access/groups.store';
import { GroupsPage } from './groups.page';

describe('GroupsPage', () => {
  const copains = adminGroup({ id: 1 });
  const voisins = adminGroup({ id: 2, name: 'Les voisins', ownerPseudo: 'Bob' });

  let api: FakeAdminGroupsApi;
  let router: { navigate: ReturnType<typeof vi.fn> };

  async function render(options: { groups?: AdminGroup[]; api?: Partial<FakeAdminGroupsApi> } = {}) {
    api = fakeAdminGroupsApi({ list: vi.fn(async () => options.groups ?? [copains, voisins]), ...options.api });
    router = { navigate: vi.fn(async () => true) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideAdminGroupsApiFake(api), AdminGroupsStore, { provide: Router, useValue: router },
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
    return { fixture, element, settle, rows };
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

  it('choisir un groupe ouvre sa page ; la liste n\'a ni membres ni modération', async () => {
    const { element, rows, settle } = await render();
    for (const id of ['rename-group', 'reset-group-name', 'delete-group']) expect(element.querySelector(`[data-testid="${id}"]`)).toBeNull();
    expect(api.members).not.toHaveBeenCalled();

    (rows()[1].querySelector('[data-testid="open-group"]') as HTMLElement).click();
    await settle();
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(['/admin/groupes', 2]);
  });
});
