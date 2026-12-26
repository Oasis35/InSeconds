import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakeLiveApi, provideFakeLiveApi } from '../../data-access/testing/fake-live-api';
import { LiveHomeEntryComponent } from './live-home-entry.component';

describe('LiveHomeEntryComponent', () => {
  async function render(permissions: string[], open: boolean, players = 0, friends: string[] = []) {
    const api = new FakeLiveApi();
    api.open = open;
    api.players = players;
    api.friends = friends;
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    TestBed.overrideComponent(LiveHomeEntryComponent, { set: { providers: [provideFakeLiveApi(api)] } });
    TestBed.inject(SessionStore).signedIn({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });
    const fixture = TestBed.createComponent(LiveHomeEntryComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();
    return { api, link: (fixture.nativeElement as HTMLElement).querySelector('[data-testid="live-entry"]') };
  }

  it('mène un testeur au live quand le mode est ouvert', async () => {
    expect((await render(['players.tester'], true)).link?.getAttribute('href')).toBe('/live');
  });

  it.each([
    ['du monde, aucun ami', 5, [], 'live.playersMany'],
    ['un seul inconnu', 1, [], undefined],
    ['personne', 0, [], undefined],
    ['un ami, même seul', 1, ['Léa'], 'live.riders.playingOne'],
    ['deux amis et personne d\'autre', 2, ['Léa', 'Tom'], 'live.riders.playingMany'],
    ['des amis et du monde', 7, ['Léa', 'Tom', 'Zoé'], /^Léa, Tom,? (et|and) live\.othersMany$/],
  ])('%s : ce que dit l\'entrée', async (_, players, friends, expected) => {
    const text = (await render(['players.tester'], true, players, friends)).link?.querySelector('[data-testid="live-entry-players"]')?.textContent?.trim();
    if (expected instanceof RegExp) expect(text).toMatch(expected);
    else expect(text).toBe(expected);
  });

  it('reste caché quand le mode est fermé', async () => {
    expect((await render(['players.tester'], false)).link).toBeNull();
  });

  it('ne demande rien au serveur pour un joueur sans le droit', async () => {
    const { api, link } = await render([], true);
    expect(link).toBeNull();
    expect(api.calls).toEqual([]);
  });
});
