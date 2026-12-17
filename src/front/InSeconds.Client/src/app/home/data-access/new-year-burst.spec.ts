import { MemoryStoragePort } from '../../core/storage/storage.port';
import { burstDay, takeNewYearBurst } from './new-year-burst';

describe('takeNewYearBurst', () => {
  it('tire les gerbes à la première ouverture du jour, puis plus ce jour-là', () => {
    const storage = new MemoryStoragePort();
    expect(takeNewYearBurst(storage, burstDay(new Date('2027-01-02T09:00:00')))).toBe(true);
    expect(takeNewYearBurst(storage, burstDay(new Date('2027-01-02T21:00:00')))).toBe(false);
  });

  it('les rend le lendemain', () => {
    const storage = new MemoryStoragePort();
    expect(takeNewYearBurst(storage, burstDay(new Date('2027-01-02T09:00:00')))).toBe(true);
    expect(takeNewYearBurst(storage, burstDay(new Date('2027-01-03T09:00:00')))).toBe(true);
  });
});
