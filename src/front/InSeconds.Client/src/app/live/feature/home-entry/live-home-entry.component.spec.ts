import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakeLiveApi, provideFakeLiveApi } from '../../data-access/testing/fake-live-api';
import { LiveHomeEntryComponent } from './live-home-entry.component';

describe('LiveHomeEntryComponent', () => {
  async function render(permissions: string[], open: boolean, players = 0) {
    const api = new FakeLiveApi();
    api.open = open;
    api.players = players;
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

  it('dit combien d\'autres y jouent, et rien quand il n\'y a personne', async () => {
    const players = (link: Element | null) => link?.querySelector('[data-testid="live-entry-players"]')?.textContent;
    expect(players((await render(['players.tester'], true, 3)).link)).toBe('live.playersMany');
    TestBed.resetTestingModule();
    expect(players((await render(['players.tester'], true)).link)).toBeUndefined();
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
