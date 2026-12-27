import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { adminLive, fakeAdminLiveApi, provideAdminLiveApiFake } from '../../data-access/testing/fake-admin-live-api';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { LivePage } from './live.page';

describe('LivePage', () => {
  afterEach(() => vi.useRealTimers());

  async function render(api = fakeAdminLiveApi()) {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideAdminLiveApiFake(api)] });
    const fixture = TestBed.createComponent(LivePage);
    const settle = async () => {
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const element = fixture.nativeElement as HTMLElement;
    return { api, fixture, element, settle, text: (id: string) => element.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() };
  }

  it('qui est à bord, la fréquentation, puis les deux listes de morceaux', async () => {
    vi.useFakeTimers();
    const { element, text } = await render();
    expect(text('live-aboard-names')).toBe('Léa, Tom');
    expect(element.querySelector('[data-testid="today-extra"] p')?.textContent).toBe('12');
    expect(element.querySelectorAll('[data-testid="live-most-missed"] [data-testid="live-track"]')).toHaveLength(1);
    expect(element.querySelector('[data-testid="live-least-liked"] [data-testid="live-tracks-empty"]')).not.toBeNull();
  });

  it('un échec se montre, « Réessayer » relit', async () => {
    vi.useFakeTimers();
    const api = fakeAdminLiveApi();
    api.read.mockRejectedValueOnce(problem(500, 'internal'));
    const { element, settle, text } = await render(api);
    (element.querySelector('[data-testid="admin-load-error"] button') as HTMLElement).click();
    await settle();
    expect(text('live-aboard-count')).toBe('2');
  });

  it('se relit toutes les 15 s, et plus du tout une fois quittée', async () => {
    vi.useFakeTimers();
    const { api, fixture, text } = await render();
    api.read.mockResolvedValue(adminLive({ aboard: [] }));
    await vi.advanceTimersByTimeAsync(15_000);
    fixture.detectChanges();
    expect(text('live-aboard-count')).toBe('0');
    fixture.destroy();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.read).toHaveBeenCalledTimes(2);
  });

  it('se relit dès le retour sur l\'onglet', async () => {
    vi.useFakeTimers();
    const { api, fixture } = await render();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(api.read).toHaveBeenCalledTimes(2);
    fixture.destroy();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(api.read).toHaveBeenCalledTimes(2);
  });
});
