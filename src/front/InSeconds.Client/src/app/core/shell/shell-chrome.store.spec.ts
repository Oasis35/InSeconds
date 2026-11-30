import { TestBed } from '@angular/core/testing';
import { ShellChromeStore } from './shell-chrome.store';

describe('ShellChromeStore', () => {
  it("commence sans accès Survie, hors manche, défi inconnu", () => {
    const store = TestBed.inject(ShellChromeStore);
    expect(store.survie()).toBe(false);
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
    store.setSurvie(true);
    store.setImmersive(true);
    store.setChallengePending('daily', true);
    expect([store.survie(), store.immersive(), store.challengePending('daily')]).toEqual([true, true, true]);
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

  it("sait si l'accès Survie a été lu", () => {
    const store = TestBed.inject(ShellChromeStore);
    expect(store.survieKnown()).toBe(false);
    store.setSurvie(false, false);
    expect(store.survieKnown()).toBe(false);
    store.setSurvie(false);
    expect(store.survieKnown()).toBe(true);
  });
});
