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

  it.each(['deezer', 'spotify', 'hand'])('dit « N jouables sur M » pour l\'origine %s dès que le serveur a compté', kind => {
    const { el } = render({ kind, announced: 30, currentPlayable: 24, ago: '' });

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(`playlists.mine.kind.${kind} · playlists.mine.playable`);
  });

  it('ne parle d\'ancienneté que quand elle est dite', () => {
    const { el } = render({ kind: 'deezer', announced: 30, currentPlayable: 24, ago: 'il y a 2 mois' });

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent).toContain('il y a 2 mois');
  });

  it('signale les titres sans extrait par une pastille ambre qui ouvre l\'explication, sans fenêtre de blocage', () => {
    const { fixture, el } = render({ announced: 30, currentPlayable: 20, silent: 10, silentChip: true });
    const explained = vi.fn();
    fixture.componentInstance.silentExplained.subscribe(explained);

    const chip = el.querySelector<HTMLButtonElement>('[data-testid="row-silent"]')!;
    expect(chip.textContent).toContain('⚠');
    chip.click();

    expect(explained).toHaveBeenCalledOnce();
    expect(el.querySelector<HTMLButtonElement>('[data-testid="row-play"]')!.disabled).toBe(false);
  });

  it('ne montre pas la pastille pour quelques titres sans extrait', () => {
    expect(render({ announced: 200, currentPlayable: 198, silent: 2, silentChip: true }).el.querySelector('[data-testid="row-silent"]')).toBeNull();
  });

  it('ne montre pas la pastille quand l\'écran ne sait pas l\'expliquer', () => {
    expect(render({ announced: 30, currentPlayable: 20, silent: 10 }).el.querySelector('[data-testid="row-silent"]')).toBeNull();
  });

  it('dit discrètement qu\'une source ne répond pas, sans rendre la playlist injouable', () => {
    const { el, button } = render({ state: 'down' });

    expect(el.querySelector<HTMLElement>('[data-testid="row-meta"]')?.style.color).toBe('var(--text-muted)');
    expect(button.disabled).toBe(false);
  });

  it('une playlist déjà jouée dit sa progression sur les jouables d\'aujourd\'hui', () => {
    const { el } = render({ seen: 10, playable: 20, currentPlayable: 40, announced: 45, ago: '' });

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.trim()).toBe('playlists.mine.seen');
  });

  it('cumule la pastille des titres sans extrait et celle des playlists trop longues', () => {
    const { el } = render({ truncatedAt: 1200, announced: 1500, silent: 10, silentChip: true });

    expect(el.querySelector('[data-testid="row-silent"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="row-capped"]')).not.toBeNull();
  });

  it('montre le crayon seulement si la liste se modifie, et l\'annonce à l\'appui', () => {
    const { fixture, el } = render({ kind: 'hand' });
    expect(el.querySelector('[data-testid="row-edit"]')).toBeNull();

    fixture.componentRef.setInput('editable', true);
    fixture.detectChanges();
    let edited = 0;
    fixture.componentInstance.edited.subscribe(() => edited++);
    el.querySelector<HTMLButtonElement>('[data-testid="row-edit"]')!.click();

    expect(edited).toBe(1);
  });

  it('la pastille des titres sautés chez les amis remplace celle des titres muets et s\'explique à l\'appui', () => {
    const { fixture, el } = render({ kind: 'deezer', silent: 40, announced: 100, silentChip: true });
    expect(el.querySelector('[data-testid="row-silent"]')).not.toBeNull();

    fixture.componentRef.setInput('sentSilent', 2);
    fixture.detectChanges();
    let explained = 0;
    fixture.componentInstance.sentSilentExplained.subscribe(() => explained++);
    el.querySelector<HTMLButtonElement>('[data-testid="row-sent-silent"]')!.click();

    expect(el.querySelector('[data-testid="row-silent"]')).toBeNull();
    expect(el.querySelector('[data-testid="row-sent-silent"]')?.textContent).toContain('playlists.mine.sentSilentOther');
    expect(explained).toBe(1);

    fixture.componentRef.setInput('sentSilent', 0);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="row-sent-silent"]')).toBeNull();
  });
});
