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
    const { el } = render({ kind: 'deezer', ago: 'hier', announced: 45, seen: 12 });

    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('playlists.mine.count · hier');
    expect(el.querySelector('[data-testid="row-info"]')).toBeNull();
  });

  it('le « i » apparaît dès qu\'un titre a été joué et l\'écran sait l\'expliquer', () => {
    const { fixture, el } = render({ announced: 1500, info: true });
    expect(el.querySelector('[data-testid="row-info"]')).toBeNull();

    fixture.componentRef.setInput('seen', 40);
    fixture.detectChanges();
    const asked = vi.fn();
    fixture.componentInstance.infoAsked.subscribe(asked);
    el.querySelector<HTMLButtonElement>('[data-testid="row-info"]')!.click();

    expect(asked).toHaveBeenCalledOnce();
    expect(el.querySelector<HTMLButtonElement>('[data-testid="row-play"]')!.disabled).toBe(false);
  });

  it.each(['gone', 'down'])('le « i » reste sur une playlist à réparer (%s) : c\'est de là qu\'un problème se signale', state => {
    const { el } = render({ announced: 45, seen: 12, info: true, state });

    expect(el.querySelector('[data-testid="row-info"]')).not.toBeNull();
  });

  it('montre la pastille des nouveaux titres, au singulier et au pluriel', () => {
    const { fixture, el } = render({ seen: 10, fresh: 12 });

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
});
