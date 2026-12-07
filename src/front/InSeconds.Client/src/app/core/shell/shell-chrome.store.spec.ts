import { TestBed } from '@angular/core/testing';
import { ShellChromeStore } from './shell-chrome.store';

describe('ShellChromeStore', () => {
  it("commence hors manche, défi inconnu", () => {
    const store = TestBed.inject(ShellChromeStore);
    expect(store.immersive()).toBe(false);
    expect(store.challengesLeft()).toBeNull();
    expect(store.hasChallengeLeft()).toBe(false);
    expect(store.allChallengesDone()).toBe(false);
    expect(store.adminAlerts()).toBeNull();
  });

  it("garde le nombre d'alertes de l'admin que son domaine pose, et l'oublie", () => {
    const store = TestBed.inject(ShellChromeStore);
    store.setAdminAlerts(2);
    expect(store.adminAlerts()).toBe(2);
    store.setAdminAlerts(null);
    expect(store.adminAlerts()).toBeNull();
  });

  it("garde ce que les pages posent", () => {
    const store = TestBed.inject(ShellChromeStore);
    store.setImmersive(true);
    store.setChallengePending('daily', true);
    expect([store.immersive(), store.challengePending('daily')]).toEqual([true, true]);
  });

  it("compte les défis que les modes déclarent, sans en connaître aucun", () => {
    const store = TestBed.inject(ShellChromeStore);
    store.setChallengePending('daily', null);
    expect(store.challengesLeft()).toBeNull();
    store.setChallengePending('daily', false);
    expect([store.challengesLeft(), store.allChallengesDone(), store.hasChallengeLeft()]).toEqual([0, true, false]);
    store.setChallengePending('autre', true);
    expect([store.challengesLeft(), store.allChallengesDone(), store.hasChallengeLeft()]).toEqual([1, false, true]);
    expect([store.challengePending('daily'), store.challengePending('autre'), store.challengePending('absent')]).toEqual([false, true, null]);
  });
});
