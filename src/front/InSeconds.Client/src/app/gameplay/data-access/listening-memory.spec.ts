import { TestBed } from '@angular/core/testing';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { ListeningMemory, listeningKey } from './listening-memory';

describe('ListeningMemory', () => {
  let storage: MemoryStoragePort;
  let memory: ListeningMemory;

  beforeEach(() => {
    storage = new MemoryStoragePort();
    TestBed.configureTestingModule({ providers: [{ provide: StoragePort, useValue: storage }] });
    memory = TestBed.inject(ListeningMemory);
  });

  it('retient la plus longue écoute du morceau, jamais une plus courte', () => {
    memory.remember('daily', { sessionId: 11, position: 2, seconds: 3 });
    memory.remember('daily', { sessionId: 11, position: 2, seconds: 1 });

    expect(memory.secondsOf('daily', 11, 2)).toBe(3);
  });

  it('ne vaut que pour ce mode, cette partie et ce morceau', () => {
    memory.remember('daily', { sessionId: 11, position: 2, seconds: 3 });

    expect(memory.secondsOf('playlists', 11, 2)).toBe(0);
    expect(memory.secondsOf('daily', 12, 2)).toBe(0);
    expect(memory.secondsOf('daily', 11, 3)).toBe(0);
  });

  it('un autre morceau de la partie remplace le précédent', () => {
    memory.remember('daily', { sessionId: 11, position: 1, seconds: 5 });
    memory.remember('daily', { sessionId: 11, position: 2, seconds: 0.5 });

    expect(memory.secondsOf('daily', 11, 1)).toBe(0);
    expect(memory.secondsOf('daily', 11, 2)).toBe(0.5);
  });

  it('jouer un autre défi ne fait pas oublier l\'écoute due du premier', () => {
    memory.remember('playlists', { sessionId: 7, position: 1, seconds: 5 });
    memory.remember('playlists', { sessionId: 8, position: 1, seconds: 0.5 });
    memory.received('playlists', { sessionId: 8, position: 1, seconds: 0.5 });

    expect(memory.secondsOf('playlists', 8, 1)).toBe(0);
    expect(memory.secondsOf('playlists', 7, 1)).toBe(5);
  });

  it('ne garde que les dix dernières parties', () => {
    for (let sessionId = 1; sessionId <= 11; sessionId++) memory.remember('playlists', { sessionId, position: 1, seconds: 1 });

    expect(memory.secondsOf('playlists', 1, 1)).toBe(0);
    expect(memory.secondsOf('playlists', 2, 1)).toBe(1);
    expect(memory.secondsOf('playlists', 11, 1)).toBe(1);
  });

  it('ce que le serveur a reçu s\'efface, pas une écoute plus longue encore en route', () => {
    memory.remember('daily', { sessionId: 11, position: 2, seconds: 3 });

    memory.received('daily', { sessionId: 11, position: 2, seconds: 1 });
    expect(memory.secondsOf('daily', 11, 2)).toBe(3);

    memory.received('daily', { sessionId: 11, position: 2, seconds: 3 });
    expect(storage.get(listeningKey('daily'))).toBeNull();
  });

  it.each(['{pas du json', 'null', '"texte"', '{"sessionId":11,"position":2,"seconds":3}', '[null]', '[{"sessionId":11,"position":2,"seconds":"3"}]', '[{"sessionId":11,"position":2}]'])(
    'une valeur abîmée (%s) compte pour rien', raw => {
      storage.set(listeningKey('daily'), raw);

      expect(memory.secondsOf('daily', 11, 2)).toBe(0);
    });
});
