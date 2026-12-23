import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { GroupAlert } from '../../domain/group-alert';
import { GroupChallengesComponent } from './group-challenges.component';

describe('GroupChallengesComponent', () => {
  const alert = (over: Partial<GroupAlert>): GroupAlert => ({
    code: 'ABCD2345', title: 'Soirée 90s', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 3, playedCount: 1, myScore: null, myRank: null, groupId: 7,
    isMine: false, isActive: true, expiresAt: new Date('2026-12-30T00:00:00Z'), endedAt: null, playedBy: [], ...over,
  });

  function render(alerts: readonly GroupAlert[], inputs: { endedLimit?: number | null; headings?: boolean; seen?: Record<string, { played: number; ended: boolean }> } = {}) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(GroupChallengesComponent);
    fixture.componentRef.setInput('alerts', alerts);
    if (inputs.endedLimit !== undefined) fixture.componentRef.setInput('endedLimit', inputs.endedLimit);
    if (inputs.headings !== undefined) fixture.componentRef.setInput('headings', inputs.headings);
    if (inputs.seen) fixture.componentRef.setInput('seen', inputs.seen);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const toPlay = alert({ code: 'PLAY2345' });
  const running = alert({ code: 'RUN23456', isMine: true });
  const finished = (code: string) => alert({ code, isActive: false, myScore: 800, myRank: 2, endedAt: new Date('2026-12-01T00:00:00Z') });

  it('range les défis en « à jouer », « en cours » et « terminés », dans cet ordre', () => {
    const element = render([finished('END23456'), running, toPlay]);

    expect(Array.from(element.querySelectorAll('[data-testid="group-section"]')).map(h => h.textContent)).toEqual([
      expect.stringContaining('toPlay'), expect.stringContaining('running'), expect.stringContaining('ended'),
    ]);
  });

  it("un défi à jouer est un lien vers le défi, les autres ouvrent la feuille de détail", () => {
    const element = render([toPlay, running]);
    const rows = element.querySelectorAll('[data-testid="group-row-open"]');

    expect(rows[0].tagName).toBe('A');
    expect(rows[0].getAttribute('href')).toBe('/p/PLAY2345');
    expect(rows[1].tagName).toBe('BUTTON');
  });

  it("coupe les défis terminés à la limite et propose l'historique complet", () => {
    const element = render([finished('END00001'), finished('END00002'), finished('END00003')], { endedLimit: 2 });

    expect(element.querySelectorAll('[data-testid="group-row"]')).toHaveLength(2);
    expect(element.querySelector('[data-testid="group-history-link"]')!.getAttribute('href')).toBe('/history/groups');
  });

  it("sans limite, liste tout et n'offre pas le lien ; sans titres de blocs, ils disparaissent", () => {
    const element = render([finished('END00001'), finished('END00002')], { endedLimit: null, headings: false });

    expect(element.querySelectorAll('[data-testid="group-row"]')).toHaveLength(2);
    expect(element.querySelector('[data-testid="group-history-link"]')).toBeNull();
    expect(element.querySelector('[data-testid="group-section"]')).toBeNull();
  });

  it('pose un point de nouveauté seulement quand quelqu\'un de plus a joué depuis la dernière visite', () => {
    const element = render([running], { seen: { 'RUN23456:7': { played: 0, ended: false } } });
    expect(element.querySelector('[data-testid="group-row-new"]')).not.toBeNull();

    TestBed.resetTestingModule();
    expect(render([running], { seen: { 'RUN23456:7': { played: 1, ended: false } } }).querySelector('[data-testid="group-row-new"]')).toBeNull();
  });
});
