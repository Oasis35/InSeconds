import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlaylistRowComponent } from './playlist-row.component';

describe('PlaylistRowComponent', () => {
  function render(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlaylistRowComponent);
    fixture.componentRef.setInput('title', 'Été 2019');
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, button: el.querySelector<HTMLButtonElement>('[data-testid="row-play"]')! };
  }

  it('montre l\'initiale sans image et le détail', () => {
    const { el } = render({ kind: 'spotify', ago: 'hier' });

    expect(el.querySelector('[data-testid="playlist-cover"]')).toBeNull();
    expect(el.textContent).toContain('É');
    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.trim()).toBe('playlists.mine.kind.spotify · hier');
  });

  it('dit le nombre de titres de Deezer dans le détail', () => {
    const { el } = render({ kind: 'deezer', ago: 'hier', announced: 45 });

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('playlists.mine.kind.deezer · playlists.mine.count · hier');
    expect(el.querySelector('[data-testid="row-capped"]')).toBeNull();
  });

  it('au-delà du plafond, une pastille ⚠ remplace le nombre dans le détail et ouvre l\'explication', () => {
    const { fixture, el } = render({ announced: 1500, truncatedAt: 1200, ago: 'hier' });
    const explained = vi.fn();
    fixture.componentInstance.explained.subscribe(explained);

    const pill = el.querySelector<HTMLButtonElement>('[data-testid="row-capped"]')!;
    expect(pill.textContent).toContain('⚠');
    expect(el.querySelector('[data-testid="row-meta"]')?.textContent).not.toContain('playlists.mine.count');
    pill.click();
    expect(explained).toHaveBeenCalledOnce();
  });

  it('dit « 45 / 87 vus » avec une barre, et « tout vu » quand tout a été tiré', () => {
    const { fixture, el } = render({ ago: 'hier', seen: 45, playable: 87 });

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('playlists.mine.seen · hier');
    expect(el.querySelector<HTMLElement>('[data-testid="row-bar"] > span')?.style.width).toBe('52%');
    fixture.componentRef.setInput('seen', 120);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('playlists.mine.allSeen · hier');
    expect(el.querySelector<HTMLElement>('[data-testid="row-bar"] > span')?.style.width).toBe('100%');
  });

  it('sans morceau vu ou sans taille connue : le détail d\'avant, pas de barre', () => {
    const { el } = render({ kind: 'deezer', ago: 'hier', announced: 45, seen: 0, playable: 87 });

    expect(el.querySelector('[data-testid="row-bar"]')).toBeNull();
    expect(el.querySelector('[data-testid="row-meta"]')?.textContent).toContain('playlists.mine.kind.deezer');
  });

  it('montre la pastille des nouveaux titres, au singulier et au pluriel', () => {
    const { fixture, el } = render({ seen: 10, playable: 50, fresh: 12 });

    expect(el.querySelector('[data-testid="row-fresh"]')?.textContent?.trim()).toBe('playlists.mine.fresh.other');
    fixture.componentRef.setInput('fresh', 1);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="row-fresh"]')?.textContent?.trim()).toBe('playlists.mine.fresh.one');
    fixture.componentRef.setInput('fresh', null);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="row-fresh"]')).toBeNull();
  });

  it('pas de pastille sur une ligne à réparer', () => {
    const { el } = render({ announced: 1500, truncatedAt: 1200, state: 'gone' });

    expect(el.querySelector('[data-testid="row-capped"]')).toBeNull();
  });

  it('émet au clic sur le rond', () => {
    const { fixture, button } = render({});
    let played = 0;
    fixture.componentInstance.played.subscribe(() => played++);

    button.click();

    expect(played).toBe(1);
  });

  it('désactive le rond pendant la lecture et pour une playlist disparue, pas pour une source qui ne répond pas', () => {
    expect(render({ state: 'loading' }).button.disabled).toBe(true);
    TestBed.resetTestingModule();
    expect(render({ state: 'gone' }).button.disabled).toBe(true);
    TestBed.resetTestingModule();
    expect(render({ state: 'down' }).button.disabled).toBe(false);
  });

  it('le ▶ est neutre par défaut', () => {
    expect(render({}).button.style.border).toContain('var(--border-neutral)');
  });

  it('avec `outline`, le ▶ est en contour ambre, sans fond', () => {
    const { button } = render({ outline: true });

    expect(button.style.border).toContain('var(--color-accent-3)');
    expect(button.style.background).not.toContain('var(--color-accent-3)');
  });

  it('avec `accent`, le ▶ est plein, même si `outline` est aussi donné', () => {
    expect(render({ accent: true, outline: true }).button.style.background).toContain('var(--color-accent-3)');
  });
});
