import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PlaylistImport } from '../domain/imports';
import { pollWhilePreparing } from './imports-polling';

const item: PlaylistImport = { id: 'a', link: 'l', title: 't', coverUrl: null, status: 'preparing', done: 0, total: 10, ahead: 0, errorCode: null };

describe('pollWhilePreparing', () => {
  afterEach(() => vi.useRealTimers());

  it('relit tant que ça avance, survit à un échec, puis dit la préparation finie', async () => {
    vi.useFakeTimers();
    const imports = signal<readonly PlaylistImport[]>([item]);
    const replies: (readonly PlaylistImport[] | null)[] = [null, [{ ...item, done: 5 }], []];
    const read = vi.fn(() => Promise.resolve(replies.length > 0 ? replies.shift()! : []));
    const finished = vi.fn();
    TestBed.runInInjectionContext(() => pollWhilePreparing(imports, read, finished, 100));
    TestBed.tick();

    await vi.advanceTimersByTimeAsync(100);
    expect(imports()[0].done).toBe(0);
    await vi.advanceTimersByTimeAsync(100);
    expect(imports()[0].done).toBe(5);
    expect(finished).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(finished).toHaveBeenCalledOnce();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(500);
    expect(read).toHaveBeenCalledTimes(3);
  });
});
