import { TestBed } from '@angular/core/testing';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { RepairMemory } from './repair-memory';

describe('RepairMemory', () => {
  let storage: MemoryStoragePort;
  let memory: RepairMemory;

  beforeEach(() => {
    storage = new MemoryStoragePort();
    TestBed.configureTestingModule({ providers: [RepairMemory, { provide: StoragePort, useValue: storage }] });
    memory = TestBed.inject(RepairMemory);
  });

  it('note un échec, puis l\'efface au tirage réussi', () => {
    expect(memory.mark('A', 'gone')).toEqual({ A: 'gone' });
    expect(memory.mark('B', 'down')).toEqual({ A: 'gone', B: 'down' });
    expect(memory.clear('A')).toEqual({ B: 'down' });
    expect(memory.clear('B')).toEqual({});
    expect(storage.get('inseconds.playlists.repair')).toBeNull();
  });

  it('oublie les codes qui ne sont plus listés', () => {
    memory.mark('A', 'gone');
    memory.mark('B', 'down');

    expect(memory.prune(['B'])).toEqual({ B: 'down' });
  });

  it('ignore un stockage abîmé', () => {
    storage.set('inseconds.playlists.repair', '{pas du json');
    expect(memory.read()).toEqual({});
    storage.set('inseconds.playlists.repair', '{"A":"autre","B":"gone"}');
    expect(memory.read()).toEqual({ B: 'gone' });
  });

  it('retient l\'interrupteur', () => {
    expect(memory.hideIssues()).toBe(false);
    memory.setHideIssues(true);
    expect(memory.hideIssues()).toBe(true);
    memory.setHideIssues(false);
    expect(memory.hideIssues()).toBe(false);
  });
});
