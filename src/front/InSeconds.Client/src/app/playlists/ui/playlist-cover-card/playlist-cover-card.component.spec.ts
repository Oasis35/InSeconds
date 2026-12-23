import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlaylistCoverCardComponent } from './playlist-cover-card.component';

describe('PlaylistCoverCardComponent', () => {
  function render(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlaylistCoverCardComponent);
    fixture.componentRef.setInput('title', 'Été 2019');
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, button: el.querySelector<HTMLButtonElement>('[data-testid="cover-play"]')! };
  }

  it('montre l\'initiale sans image et le titre, sans ligne d\'état quand tout va bien', () => {
    const { el } = render({});

    expect(el.querySelector('[data-testid="playlist-cover"]')).toBeNull();
    expect(el.textContent).toContain('É');
    expect(el.querySelector('[data-testid="cover-title"]')?.textContent?.trim()).toBe('Été 2019');
    expect(el.querySelector('[data-testid="cover-meta"]')).toBeNull();
  });

  it('dit les nouveaux titres en pastille', () => {
    const { el } = render({ fresh: 3 });

    expect(el.querySelector('[data-testid="cover-fresh"] [aria-hidden="true"]')?.textContent?.trim()).toBe('+3');
    // Le nom du bouton ne dit que quoi jouer : les nouveaux titres le décrivent.
    const described = el.querySelector('[data-testid="cover-play"]')!.getAttribute('aria-describedby')!;
    expect(el.querySelector(`#${described}`)?.textContent?.trim()).toBe('playlists.tile.fresh');
  });

  it('un toucher sur la carte entière lance la lecture', () => {
    const { fixture, button } = render({});
    const played = vi.fn();
    fixture.componentInstance.played.subscribe(played);

    button.click();

    expect(played).toHaveBeenCalledOnce();
  });

  it('une playlist en lecture ou introuvable ne se lance pas, et l\'introuvable perd son ▶ et sa pastille', () => {
    const loading = render({ state: 'loading' });
    expect(loading.button.disabled).toBe(true);
    expect(loading.el.querySelector('[data-testid="cover-meta"]')?.textContent?.trim()).toBe('playlists.mine.loading');

    TestBed.resetTestingModule();
    const gone = render({ state: 'gone', fresh: 3 });
    expect(gone.button.disabled).toBe(true);
    expect(gone.el.querySelector('[data-testid="cover-fresh"]')).toBeNull();
    expect(gone.el.querySelector('svg')).toBeNull();
  });

  it('une source qui ne répond pas reste lancée (↻), sans la pastille des nouveaux', () => {
    const { el, button } = render({ state: 'down', fresh: 3 });

    expect(button.disabled).toBe(false);
    expect(el.querySelector('[data-testid="cover-fresh"]')).toBeNull();
    expect(el.querySelector('[data-testid="cover-meta"]')?.textContent?.trim()).toBe('playlists.mine.down');
  });
});
