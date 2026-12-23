import { TestBed } from '@angular/core/testing';
import { FakeDailyApi, provideFakeDailyApi } from './testing/fake-daily-api';
import { EarProfileStore } from './ear-profile.store';

describe('EarProfileStore', () => {
  function create(fake = new FakeDailyApi()) {
    TestBed.configureTestingModule({ providers: [EarProfileStore, provideFakeDailyApi(fake)] });
    return { store: TestBed.inject(EarProfileStore), fake };
  }

  it('lit le profil de la période demandée', async () => {
    const { store, fake } = create();

    await store.load('6m');

    expect(fake.calls).toEqual(['earProfile 6m']);
    expect(store.status()).toBe('ready');
    expect(store.period()).toBe('6m');
    expect(store.profile()?.bestStreak).toBe(14);
  });

  it('passe en erreur quand la lecture échoue', async () => {
    const fake = new FakeDailyApi();
    fake.earProfile = new Error('panne');
    const { store } = create(fake);

    await store.load('8w');

    expect(store.status()).toBe('error');
  });

  it('lit le maximum d\'un défi dans les réglages, et s\'en passe s\'ils échouent', async () => {
    const { store, fake } = create();
    const { tracksPerChallenge, durationScores } = fake.settings as Exclude<typeof fake.settings, Error>;
    await store.loadMaxScore();
    expect(store.maxScore()).toBe(tracksPerChallenge * Math.max(...durationScores.map(d => d.score)));
    TestBed.resetTestingModule();

    const failing = new FakeDailyApi();
    failing.settings = new Error('panne');
    const second = create(failing).store;
    await second.loadMaxScore();
    await second.load('8w');
    expect(second.maxScore()).toBeNull();
    expect(second.status()).toBe('ready');
  });
});
