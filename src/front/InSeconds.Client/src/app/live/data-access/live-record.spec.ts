import { TestBed } from '@angular/core/testing';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { LIVE_RECORD_KEY, LiveRecord } from './live-record';

describe('LiveRecord', () => {
  it('garde le meilleur trajet sur l\'appareil, et ignore une valeur illisible', () => {
    const storage = new MemoryStoragePort();
    TestBed.configureTestingModule({ providers: [{ provide: StoragePort, useValue: storage }] });
    const record = TestBed.inject(LiveRecord);

    expect(record.read()).toBeNull();
    record.save(3350);
    expect(record.read()).toBe(3350);
    storage.set(LIVE_RECORD_KEY, 'abc');
    expect(record.read()).toBeNull();
  });
});
