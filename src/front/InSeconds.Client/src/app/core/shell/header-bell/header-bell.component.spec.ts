import { ChangeDetectionStrategy, Component, Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../testing/settle';
import { InstallMode } from '../../pwa/install-environment';
import { InstallPromptService } from '../../pwa/install-prompt.service';
import { SessionStore } from '../../session/session.store';
import { BELL_NEWS, BELL_SETTINGS } from './bell-parts';
import { HeaderBellComponent } from './header-bell.component';

@Component({ selector: 'app-fake-list', template: '<p data-testid="fake-list"></p>', changeDetection: ChangeDetectionStrategy.OnPush })
class FakeListComponent {}
@Component({ selector: 'app-fake-row', template: '<p data-testid="fake-row"></p>', changeDetection: ChangeDetectionStrategy.OnPush })
class FakeRowComponent {}

@Component({ selector: 'app-fake-week', template: '<p data-testid="fake-week"></p>', changeDetection: ChangeDetectionStrategy.OnPush })
class FakeWeekComponent {}

const unread = signal(0);
const available = signal(true);
const opened = vi.fn();
const refresh = vi.fn();
class FakeNews {
  readonly unread = unread;
  readonly count = unread;
  readonly showsEmpty = true;
  readonly list = FakeListComponent;
}
class FakeWeekNews {
  readonly unread = signal(1);
  readonly count = signal(1);
  readonly showsEmpty = false;
  readonly list = FakeWeekComponent;
}
class FakeSettings {
  readonly available = available;
  readonly invites = (games: number) => games >= 3;
  readonly opened = opened;
  readonly refresh = refresh;
  readonly row = FakeRowComponent;
}

describe('HeaderBellComponent', () => {
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });
  const load = vi.fn<() => Promise<Type<FakeNews>>>();

  beforeEach(() => {
    unread.set(0);
    available.set(true);
    opened.mockClear();
    refresh.mockClear();
    load.mockReset().mockResolvedValue(FakeNews);
  });

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach(el => (el.innerHTML = '')));

  async function render(options: { permissions?: string[]; install?: InstallMode | null; games?: number; visitor?: boolean; week?: boolean } = {}) {
    const promptNative = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        FakeNews, FakeWeekNews, FakeSettings,
        {
          provide: BELL_NEWS,
          useValue: [
            { permission: 'playlists.access', load },
            ...(options.week ? [{ permission: null, load: () => Promise.resolve(FakeWeekNews) }] : []),
          ],
        },
        { provide: BELL_SETTINGS, useValue: { permission: null, load: () => Promise.resolve(FakeSettings) } },
        { provide: InstallPromptService, useValue: { mode: signal(options.install ?? null), promptNative } },
      ],
    });
    if (!options.visitor) TestBed.inject(SessionStore).signedIn(player(options.permissions ?? []));
    const fixture = TestBed.createComponent(HeaderBellComponent);
    fixture.componentRef.setInput('gamesPlayed', options.games ?? 2);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { fixture.detectChanges(); await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    await settle();
    const get = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const inBubble = (id: string) => document.querySelector<HTMLElement>(`[data-testid="bell-bubble"] [data-testid="${id}"]`);
    const open = async () => { get('home-bell')!.click(); await settle(); };
    return { el, get, inBubble, open, settle, promptNative };
  }

  it('n\'existe pas quand il n\'y a rien à y mettre, et ne charge rien sans le droit', async () => {
    const { get } = await render({ visitor: true });

    expect(get('home-bell')).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('grise au repos, elle passe en blanc, s\'agite et compte les nouvelles pas lues, sans le point ambre', async () => {
    unread.set(2);
    const { get, el, settle } = await render({ permissions: ['playlists.access', 'players.tester'], games: 5 });

    expect(get('home-bell-count')?.textContent?.trim()).toBe('2');
    expect(get('home-bell-dot')).toBeNull();
    expect(el.querySelector('svg')!.classList.contains('ringing')).toBe(true);
    expect(get('home-bell')!.className).toContain('text-(--text-hi)');

    unread.set(0);
    await settle();
    expect(get('home-bell-count')).toBeNull();
    expect(get('home-bell-dot')).not.toBeNull();
    expect(el.querySelector('svg')!.classList.contains('ringing')).toBe(false);
    expect(get('home-bell')!.className).toContain('text-(--text-light)');
  });

  it('ouvre la bulle : les nouvelles, puis l\'interrupteur et l\'installation', async () => {
    const { inBubble, open } = await render({ permissions: ['playlists.access', 'players.tester'], install: 'native' });
    expect(refresh).toHaveBeenCalledTimes(1);
    await open();

    expect(opened).toHaveBeenCalledTimes(1);
    expect(inBubble('fake-list')).not.toBeNull();
    expect(inBubble('fake-row')).not.toBeNull();
    expect(inBubble('bell-install')).not.toBeNull();
  });

  it('une partie sans ligne s\'efface devant celle qui en a, et leurs nouvelles pas lues s\'additionnent', async () => {
    const { get, inBubble, open } = await render({ permissions: ['playlists.access'], week: true });
    expect(get('home-bell-count')?.textContent?.trim()).toBe('1');
    await open();

    expect(inBubble('fake-week')).not.toBeNull();
    expect(inBubble('fake-list')).toBeNull();
  });

  it('les deux parties avec des lignes s\'affichent ensemble', async () => {
    unread.set(2);
    const { get, inBubble, open } = await render({ permissions: ['playlists.access'], week: true });
    expect(get('home-bell-count')?.textContent?.trim()).toBe('3');
    await open();

    expect(inBubble('fake-week')).not.toBeNull();
    expect(inBubble('fake-list')).not.toBeNull();
  });

  it('un joueur sans compte y trouve l\'interrupteur et l\'installation, sans nouvelles', async () => {
    const { inBubble, open } = await render({ install: 'native' });
    await open();

    expect(inBubble('fake-list')).toBeNull();
    expect(inBubble('fake-row')).not.toBeNull();
    expect(inBubble('bell-install')).not.toBeNull();
  });

  it('l\'installation seule ne la montre pas à un nouveau joueur', async () => {
    available.set(false);
    expect((await render({ install: 'native', games: 1 })).get('home-bell')).toBeNull();
  });

  it('un domaine qui ne se charge pas n\'empêche pas la cloche', async () => {
    load.mockRejectedValue(new Error('réseau'));
    const { get } = await render({ permissions: ['playlists.access'], install: 'native' });

    expect(get('home-bell')).not.toBeNull();
  });

  it('Android : « Installer » ferme la bulle et lance l\'invite du navigateur', async () => {
    const { inBubble, open, settle, promptNative } = await render({ install: 'native' });
    await open();
    inBubble('bell-install')!.click();
    await settle();

    expect(promptNative).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-testid="bell-bubble"]')).toBeNull();
  });

  it('iPhone : « Installer » déplie les étapes de Safari', async () => {
    const { inBubble, open, settle, promptNative } = await render({ install: 'ios' });
    await open();
    expect(inBubble('install-steps')).toBeNull();
    inBubble('bell-install')!.click();
    await settle();

    expect(inBubble('install-steps')).not.toBeNull();
    expect(inBubble('bell-install')!.getAttribute('aria-expanded')).toBe('true');
    expect(promptNative).not.toHaveBeenCalled();
  });
});
