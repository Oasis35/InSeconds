import { TestBed } from '@angular/core/testing';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { DayTurnNotice } from './day-turn-notice';

describe('DayTurnNotice', () => {
  it('une fois par jour de jeu', () => {
    TestBed.configureTestingModule({ providers: [{ provide: StoragePort, useValue: new MemoryStoragePort() }] });
    const notice = TestBed.inject(DayTurnNotice);

    expect(notice.due('2027-01-01')).toBe(true);
    notice.remember('2027-01-01');
    expect(notice.due('2027-01-01')).toBe(false);
    expect(notice.due('2027-01-02')).toBe(true);
  });
});
