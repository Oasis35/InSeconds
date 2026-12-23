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
    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('playlists.mine.kind.spotify · hier');
  });

  it('dit le nombre total de titres, sans origine, barre ni pastille', () => {
    const { el } = render({ kind: 'deezer', ago: 'hier', announced: 45 });

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('playlists.mine.count · hier');
  });

  it('la ligne entière et « ⋮ » ouvrent la fiche, le ▶ non', () => {
    const { fixture, el, button } = render({ announced: 1500 });
    const opened = vi.fn();
    const played = vi.fn();
    fixture.componentInstance.opened.subscribe(opened);
    fixture.componentInstance.played.subscribe(played);

    el.querySelector<HTMLButtonElement>('[data-testid="row-open"]')!.click();
    el.querySelector<HTMLButtonElement>('[data-testid="row-menu"]')!.click();

    expect(opened).toHaveBeenCalledTimes(2);
    expect(played).not.toHaveBeenCalled();
    button.click();
    expect(played).toHaveBeenCalledOnce();
    expect(opened).toHaveBeenCalledTimes(2);
  });

  it.each(['loading', 'gone', 'down'])('« ⋮ » reste sur une playlist en état %s : c\'est de là qu\'elle se supprime ou qu\'un problème se signale', state => {
    const { el } = render({ announced: 45, state });

    expect(el.querySelector<HTMLButtonElement>('[data-testid="row-menu"]')!.disabled).toBe(false);
  });

  it('montre la pastille des nouveaux titres, au singulier et au pluriel', () => {
    const { fixture, el } = render({ fresh: 12 });

    expect(el.querySelector('[data-testid="row-fresh"]')?.textContent?.trim()).toBe('playlists.mine.fresh.other');
    fixture.componentRef.setInput('fresh', 1);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="row-fresh"]')?.textContent?.trim()).toBe('playlists.mine.fresh.one');
    fixture.componentRef.setInput('fresh', null);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="row-fresh"]')).toBeNull();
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

  it('ne parle d\'ancienneté que quand elle est dite', () => {
    const { el } = render({ kind: 'deezer', announced: 30, ago: 'il y a 2 mois' });

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent).toContain('il y a 2 mois');
  });

  it('dit discrètement qu\'une source ne répond pas, sans rendre la playlist injouable', () => {
    const { el, button } = render({ state: 'down' });

    expect(el.querySelector<HTMLElement>('[data-testid="row-meta"]')?.style.color).toBe('var(--text-muted)');
    expect(button.disabled).toBe(false);
  });

  it('la pastille des nouveaux titres tient sur une ligne', () => {
    const { el } = render({ fresh: 3 });

    expect(el.querySelector('[data-testid="row-fresh"]')?.classList.contains('whitespace-nowrap')).toBe(true);
  });
});
