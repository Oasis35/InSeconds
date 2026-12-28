import { TestBed } from '@angular/core/testing';
import { AdminGroupsStore } from './groups.store';
import { FakeAdminGroupsApi, adminGroup, adminGroupMember, fakeAdminGroupsApi, provideAdminGroupsApiFake } from './testing/fake-admin-groups-api';
import { problem } from './testing/fake-catalogue-api';

describe('AdminGroupsStore', () => {
  const copains = adminGroup({ id: 1 });
  const voisins = adminGroup({ id: 2, name: 'Les voisins', ownerPseudo: 'Bob' });

  let api: FakeAdminGroupsApi;

  function create(overrides: Partial<FakeAdminGroupsApi> = {}) {
    api = fakeAdminGroupsApi({ list: vi.fn(async () => [copains, voisins]), ...overrides });
    TestBed.configureTestingModule({ providers: [provideAdminGroupsApiFake(api), AdminGroupsStore] });
    return TestBed.inject(AdminGroupsStore);
  }

  it('charge les groupes', async () => {
    const store = create();
    await store.load();
    expect(store.groups()).toEqual([copains, voisins]);
    expect(store.isFulfilled()).toBe(true);
  });

  it('garde l\'erreur de chargement, et un nouveau chargement la remplace', async () => {
    const list = vi.fn().mockRejectedValueOnce(problem(500, 'common.unexpected')).mockResolvedValueOnce([copains]);
    const store = create({ list });
    await store.load();
    expect(store.error()?.code).toBe('common.unexpected');

    const retry = store.load();
    expect(store.isPending()).toBe(true);
    await retry;

    expect(store.error()).toBeNull();
    expect(store.groups()).toEqual([copains]);
  });

  it('rouvrir la liste la relit sans la vider ; un échec se lit', async () => {
    const list = vi.fn().mockResolvedValueOnce([copains]).mockResolvedValueOnce([copains, voisins]).mockRejectedValueOnce(problem(500, 'common.unexpected'));
    const store = create({ list });
    await store.open();
    const again = store.open();
    expect(store.isPending()).toBe(false);
    expect(store.groups()).toEqual([copains]);
    await again;
    expect(store.groups()).toEqual([copains, voisins]);

    await store.open();
    expect(store.error()?.code).toBe('common.unexpected');
  });

  it('filtre par nom ou par créateur', async () => {
    const store = create();
    await store.load();
    store.setFilter('bob');
    expect(store.filteredGroups()).toEqual([voisins]);
  });

  it('renomme, puis relit : le nom affiché est celui du serveur', async () => {
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValueOnce([adminGroup({ id: 1, name: 'Les amis' }), voisins]);
    const store = create({ list });
    await store.load();
    const pending = store.renameGroup(1, '  Les amis ');
    expect(store.groups()[0].name).toBe('Les copains');
    expect(await pending).toBe(true);
    expect(api.rename).toHaveBeenCalledWith(1, '  Les amis ');
    expect(list).toHaveBeenCalledTimes(2);
    expect(store.groups()[0].name).toBe('Les amis');
    expect(store.pendingIds()).toEqual([]);
    expect(store.isFulfilled()).toBe(true);
  });

  it('un renommage refusé garde l\'ancien nom et le code d\'erreur, sans relire', async () => {
    const store = create({ rename: vi.fn(() => Promise.reject(problem(400, 'social.invalid_name'))) });
    await store.load();
    expect(await store.renameGroup(1, 'ab')).toBe(false);
    expect(store.groups()[0].name).toBe('Les copains');
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(store.actionError()).toMatchObject({ groupId: 1, error: { code: 'social.invalid_name' } });
    store.clearActionError();
    expect(store.actionError()).toBeNull();
  });

  it('remet le nom à zéro, puis relit le nom de remplacement', async () => {
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValueOnce([copains, adminGroup({ id: 2, name: 'Groupe 2' })]);
    const store = create({ list });
    await store.load();
    expect(await store.resetGroupName(2)).toBe(true);
    expect(api.resetName).toHaveBeenCalledWith(2);
    expect(store.groups()[1].name).toBe('Groupe 2');
  });

  it('supprime le groupe, puis relit : il disparaît de la liste', async () => {
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValueOnce([voisins]);
    const store = create({ list });
    await store.load();
    const pending = store.removeGroup(1);
    expect(store.groups()).toHaveLength(2);
    expect(await pending).toBe(true);
    expect(store.groups()).toEqual([voisins]);
  });

  it('une suppression refusée garde le groupe', async () => {
    const store = create({ remove: vi.fn(() => Promise.reject(problem(404, 'social.group_not_found'))) });
    await store.load();
    expect(await store.removeGroup(1)).toBe(false);
    expect(store.groups()).toHaveLength(2);
    expect(store.actionError()?.error.code).toBe('social.group_not_found');
  });

  it('ouvre un groupe et lit ses membres, puis le ferme', async () => {
    const alice = adminGroupMember({ pseudo: 'Alice', isOwner: true });
    const store = create({ members: vi.fn(async () => [alice]) });
    await store.load();
    expect(store.selectedMembers()).toBeNull();

    await store.show(1);
    expect(api.members).toHaveBeenCalledWith(1);
    expect(store.selectedId()).toBe(1);
    expect(store.selectedMembers()).toEqual({ members: [alice], status: 'idle' });

    await store.show(null);
    expect(store.selectedId()).toBeNull();
    expect(store.selectedMembers()).toBeNull();
  });

  it('un seul groupe est ouvert à la fois, et ses membres sont relus à chaque ouverture', async () => {
    const store = create();
    await store.load();
    await store.show(1);
    await store.show(2);
    expect(store.selectedId()).toBe(2);
    await store.show(1);
    expect(api.members).toHaveBeenCalledTimes(3);
  });

  it('rouvrir le groupe déjà ouvert ne relit rien', async () => {
    const store = create();
    await store.load();
    await store.show(1);
    await store.show(1);
    expect(api.members).toHaveBeenCalledTimes(1);
  });

  it('garde l\'erreur de lecture des membres, sans toucher la liste', async () => {
    const store = create({ members: vi.fn(() => Promise.reject(problem(500, 'common.unexpected'))) });
    await store.load();
    await store.show(1);
    expect(store.selectedMembers()).toEqual({ members: null, status: 'error' });
    expect(store.groups()).toHaveLength(2);
  });

  it('ignore la réponse des membres d\'un groupe refermé entre-temps', async () => {
    type Members = ReturnType<typeof adminGroupMember>[];
    let release: (members: Members) => void = () => undefined;
    const store = create({ members: vi.fn(() => new Promise<Members>(resolve => { release = resolve; })) });
    await store.load();
    const pending = store.show(1);
    await store.show(null);
    release([adminGroupMember()]);
    await pending;
    expect(store.selectedId()).toBeNull();
    expect(store.members()).toEqual({});
  });

  it('supprimer le groupe ouvert vide sa page', async () => {
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValueOnce([voisins]);
    const store = create({ list });
    await store.load();
    await store.show(1);
    await store.removeGroup(1);
    expect(store.selectedId()).toBeNull();
  });

  it('changer d\'ouverture efface l\'erreur du groupe précédent', async () => {
    const store = create({ rename: vi.fn(() => Promise.reject(problem(400, 'social.invalid_name'))) });
    await store.load();
    await store.show(1);
    await store.renameGroup(1, 'ab');
    expect(store.actionError()).not.toBeNull();
    await store.show(2);
    expect(store.actionError()).toBeNull();
  });

  it('confie le groupe à un membre puis relit la liste et les membres, sans repasser par le chargement', async () => {
    const afterTransfer = [adminGroupMember({ pseudo: 'Alice' }), adminGroupMember({ pseudo: 'Bob', isOwner: true })];
    const store = create({ members: vi.fn().mockResolvedValueOnce([adminGroupMember({ pseudo: 'Alice', isOwner: true })]).mockResolvedValue(afterTransfer) });
    await store.load();
    await store.show(1);

    expect(await store.transferOwner(1, 'Bob')).toBe(true);

    expect(api.transferOwner).toHaveBeenCalledWith(1, 'Bob');
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(store.selectedMembers()?.members).toEqual(afterTransfer);
    expect(store.isFulfilled()).toBe(true);
  });

  it('un changement de créateur refusé garde l\'erreur et la liste', async () => {
    const store = create({ transferOwner: vi.fn(() => Promise.reject(problem(400, 'social.invalid_successor'))) });
    await store.load();
    await store.show(1);

    expect(await store.transferOwner(1, 'Inconnu')).toBe(false);

    expect(store.actionError()).toMatchObject({ groupId: 1, error: { code: 'social.invalid_successor' } });
    expect(store.selectedId()).toBe(1);
  });

  it('retire un membre avec le successeur, puis relit', async () => {
    const store = create();
    await store.load();
    await store.show(1);

    expect(await store.removeMember(1, 'Alice', 'Bob')).toBe(true);

    expect(api.removeMember).toHaveBeenCalledWith(1, 'Alice', 'Bob');
    expect(api.members).toHaveBeenCalledTimes(2);
  });

  it('retirer le dernier membre : le groupe disparaît de la liste et sa page se vide', async () => {
    const store = create({ list: vi.fn().mockResolvedValueOnce([copains, voisins]).mockResolvedValue([voisins]) });
    await store.load();
    await store.show(1);

    expect(await store.removeMember(1, 'Alice', null)).toBe(true);

    expect(store.groups()).toEqual([voisins]);
    expect(store.selectedId()).toBeNull();
  });

  it('un retrait refusé (créateur sans successeur) garde l\'erreur', async () => {
    const store = create({ removeMember: vi.fn(() => Promise.reject(problem(409, 'social.owner_must_hand_over'))) });
    await store.load();
    await store.show(1);

    expect(await store.removeMember(1, 'Alice', null)).toBe(false);

    expect(store.actionError()).toMatchObject({ groupId: 1, error: { code: 'social.owner_must_hand_over' } });
  });

  it('ignore une seconde action sur un groupe dont l\'API n\'a pas répondu', async () => {
    let release: () => void = () => undefined;
    const store = create({ remove: vi.fn(() => new Promise<void>(resolve => { release = resolve; })) });
    await store.load();
    const first = store.removeGroup(1);
    expect(store.pendingIds()).toEqual([1]);
    expect(await store.removeGroup(1)).toBe(false);
    release();
    await first;
    expect(api.remove).toHaveBeenCalledTimes(1);
  });

  it("une relecture qui échoue après une action acceptée ne la fait pas passer pour un échec", async () => {
    const list = vi.fn().mockResolvedValueOnce([copains, voisins]).mockRejectedValueOnce(problem(500, 'common.unexpected'));
    const store = create({ list });
    await store.load();

    expect(await store.renameGroup(1, 'Les amis')).toBe(true);

    expect(store.actionError()).toBeNull();
    expect(store.error()?.code).toBe('common.unexpected');
  });

  it("une relecture des membres qui échoue après une action laisse la feuille en erreur, pas en chargement", async () => {
    const members = vi.fn().mockResolvedValueOnce([adminGroupMember()]).mockRejectedValueOnce(problem(500, 'common.unexpected'));
    const store = create({ members });
    await store.load();
    await store.show(1);

    await store.transferOwner(1, 'Bob');

    expect(store.selectedMembers()?.status).toBe('error');
  });
});
