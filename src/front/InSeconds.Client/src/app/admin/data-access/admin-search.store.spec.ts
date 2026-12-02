import { TestBed } from '@angular/core/testing';
import { SearchIndex } from '../domain/admin-search';
import { AdminSearchApi } from './admin-search.api';
import { AdminSearchStore } from './admin-search.store';

const index: SearchIndex = {
  players: [{ id: 'p1', pseudo: 'Bob' }],
  groups: [{ id: 1, name: 'Les copains', memberCount: 2 }],
  tracks: [{ id: 10, artist: 'Abba', title: 'Waterloo' }],
};

describe('AdminSearchStore', () => {
  function create(load: () => Promise<{ index: SearchIndex; failed: boolean }>) {
    const api = { load: vi.fn(load) };
    TestBed.configureTestingModule({ providers: [AdminSearchStore, { provide: AdminSearchApi, useValue: api }] });
    return { store: TestBed.inject(AdminSearchStore), api };
  }

  it("ne lit rien avant l'ouverture, puis lit les listes et cherche dedans", async () => {
    const { store, api } = create(async () => ({ index, failed: false }));
    expect(api.load).not.toHaveBeenCalled();

    await store.open();
    store.setQuery('bob');

    expect(api.load).toHaveBeenCalledTimes(1);
    expect(store.status()).toBe('ready');
    expect(store.results().players.map(p => p.id)).toEqual(['p1']);
  });

  it('chaque ouverture vide le texte et relit les listes', async () => {
    const { store, api } = create(async () => ({ index, failed: false }));
    await store.open();
    store.setQuery('abba');

    await store.open();

    expect(store.query()).toBe('');
    expect(api.load).toHaveBeenCalledTimes(2);
  });

  it('une liste en échec se dit, les autres restent cherchables', async () => {
    const { store } = create(async () => ({ index: { ...index, tracks: [] }, failed: true }));

    await store.open();
    store.setQuery('copains');

    expect(store.status()).toBe('error');
    expect(store.results().groups).toHaveLength(1);
  });

  it('retrouve un joueur par son pseudo en lisant les listes au besoin', async () => {
    const { store, api } = create(async () => ({ index, failed: false }));

    expect((await store.playerByPseudo('bob'))?.id).toBe('p1');
    await store.playerByPseudo('bob');

    expect(api.load).toHaveBeenCalledTimes(1);
  });

  it("un pseudo absent des listes lues plus tôt déclenche une relecture, puis rend null s'il manque encore", async () => {
    const { store, api } = create(async () => ({ index, failed: false }));
    await store.open();

    expect(await store.playerByPseudo('Zoe')).toBeNull();

    expect(api.load).toHaveBeenCalledTimes(2);
  });
});
