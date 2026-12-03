import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { poolTrack } from '../../../domain/testing/pool-track.fixture';
import { ThemeRow } from '../../../domain/themes';
import { ThemeDetailComponent } from './theme-detail.component';

describe('ThemeDetailComponent', () => {
  const tracks = [
    poolTrack({ id: 1, artist: 'a-ha', title: 'Take On Me' }),
    poolTrack({ id: 2, artist: 'Toto', title: 'Africa', preview: 'missing' }),
    poolTrack({ id: 3, artist: 'Soft Cell', title: 'Tainted Love', isDisabled: true }),
  ];

  function render(theme: ThemeRow = { id: 1, name: 'Années 80', icon: null, total: 3, playable: 1, health: 'unplayable' }) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ThemeDetailComponent);
    fixture.componentRef.setInput('theme', theme);
    fixture.componentRef.setInput('tracks', tracks);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, cmp: fixture.componentInstance };
  }

  function openMenu(r: { el: HTMLElement; fixture: { detectChanges(): void } }) {
    r.el.querySelector<HTMLButtonElement>('[data-testid="theme-more"]')!.click();
    r.fixture.detectChanges();
  }

  it('avertit qu\'il manque des morceaux jouables, et seulement alors', () => {
    expect(render().el.querySelector('[data-testid="theme-warning"]')).not.toBeNull();
    TestBed.resetTestingModule();
    expect(render({ id: 1, name: 'Films', icon: null, total: 20, playable: 20, health: 'varied' }).el.querySelector('[data-testid="theme-warning"]')).toBeNull();
  });

  it('montre l\'icône du thème et ouvre le choix d\'icône', () => {
    const { el, cmp } = render({ id: 1, name: 'Années 80', icon: 'music', total: 3, playable: 1, health: 'unplayable' });
    let picked = 0;
    cmp.pickIcon.subscribe(() => picked++);

    expect(el.querySelector('h2 svg')).not.toBeNull();
    (el.querySelector('[data-testid="theme-icon-open"]') as HTMLElement).click();

    expect(picked).toBe(1);
  });

  it('liste les morceaux avec leur état (sans extrait, désactivé)', () => {
    const { el } = render();

    expect(el.querySelectorAll('[data-testid="theme-track"]')).toHaveLength(3);
    expect(el.textContent).toContain('admin.themes.noPreview');
    expect(el.textContent).toContain('admin.themes.disabled');
  });

  it('écoute, retire du thème et ouvre l\'ajout', () => {
    const { el, cmp } = render();
    const listened: number[] = [];
    const removed: number[] = [];
    let opened = 0;
    cmp.listen.subscribe(t => listened.push(t.id));
    cmp.removeTrack.subscribe(t => removed.push(t.id));
    cmp.addTracks.subscribe(() => opened++);

    el.querySelectorAll<HTMLButtonElement>('[data-testid="theme-track"] button')[0].click();
    el.querySelectorAll<HTMLButtonElement>('[data-testid="theme-track-remove"]')[1].click();
    el.querySelector<HTMLButtonElement>('[data-testid="theme-add-open"]')!.click();

    expect(listened).toEqual([1]);
    expect(removed).toEqual([2]);
    expect(opened).toBe(1);
  });

  it('cherche dans les morceaux du thème', () => {
    const { el, fixture } = render();
    const input = el.querySelector<HTMLInputElement>('[data-testid="theme-track-search"]')!;

    input.value = 'toto africa';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(el.querySelectorAll('[data-testid="theme-track"]')).toHaveLength(1);
  });

  it('ne laisse supprimer qu\'un thème sans morceau', () => {
    const view = render();
    const { el } = view;
    openMenu(view);
    expect(el.querySelector<HTMLButtonElement>('[data-testid="theme-delete"]')!.disabled).toBe(true);
    TestBed.resetTestingModule();
    const empty = render({ id: 2, name: 'Vide', icon: null, total: 0, playable: 0, health: 'unplayable' });
    openMenu(empty);
    expect(empty.el.querySelector<HTMLButtonElement>('[data-testid="theme-delete"]')!.disabled).toBe(false);
  });

  function rename(el: HTMLElement, fixture: { detectChanges(): void }, value: string, submit = true) {
    el.querySelector<HTMLButtonElement>('[data-testid="theme-rename"]')!.click();
    fixture.detectChanges();
    const input = el.querySelector<HTMLInputElement>('[data-testid="theme-name-input"]')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    if (submit) el.querySelector<HTMLButtonElement>('[data-testid="theme-rename-save"]')!.click();
    fixture.detectChanges();
  }

  it('renomme au clic sur « Enregistrer », pas avant', () => {
    const { el, fixture, cmp } = render();
    const renamed: string[] = [];
    cmp.rename.subscribe(v => renamed.push(v));

    rename(el, fixture, '  Eighties ', false);
    el.querySelector<HTMLInputElement>('[data-testid="theme-name-input"]')!.dispatchEvent(new Event('change'));
    expect(renamed).toEqual([]);

    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    expect(renamed).toEqual(['Eighties']);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="theme-name-input"]')).toBeNull();
  });

  it('« Annuler » referme le champ sans rien envoyer', () => {
    const { el, fixture, cmp } = render();
    const renamed: string[] = [];
    cmp.rename.subscribe(v => renamed.push(v));

    rename(el, fixture, 'Autre', false);
    el.querySelector<HTMLButtonElement>('[data-testid="theme-rename-cancel"]')!.click();
    fixture.detectChanges();

    expect(renamed).toEqual([]);
    expect(el.querySelector('[data-testid="theme-name-input"]')).toBeNull();
  });

  it("n'envoie pas un nom vide ou inchangé : « Enregistrer » est grisé", () => {
    const { el, fixture, cmp } = render();
    const renamed: string[] = [];
    cmp.rename.subscribe(v => renamed.push(v));

    for (const value of ['   ', 'Années 80']) {
      rename(el, fixture, value, false);
      expect(el.querySelector<HTMLButtonElement>('[data-testid="theme-rename-save"]')!.disabled).toBe(true);
      el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    }

    expect(renamed).toEqual([]);
  });

  it('« Vider le thème » émet, grisé quand le thème est déjà vide, et rappelle que les morceaux restent', () => {
    const view = render();
    const { el, cmp } = view;
    let cleared = 0;
    cmp.clear.subscribe(() => cleared++);

    openMenu(view);
    el.querySelector<HTMLButtonElement>('[data-testid="theme-clear"]')!.click();

    expect(cleared).toBe(1);
    expect(el.querySelector('[data-testid="theme-clear-hint"]')?.textContent).toContain('admin.themes.clearHint');
    TestBed.resetTestingModule();
    const empty = render({ id: 2, name: 'Vide', icon: null, total: 0, playable: 0, health: 'unplayable' });
    openMenu(empty);
    expect(empty.el.querySelector<HTMLButtonElement>('[data-testid="theme-clear"]')!.disabled).toBe(true);
  });

  describe('pagination', () => {
    const many = Array.from({ length: 23 }, (_, i) => poolTrack({ id: i + 1, artist: 'Artiste', title: `Titre ${String(i + 1).padStart(2, '0')}` }));

    function renderMany(page = 0) {
      TestBed.configureTestingModule({ providers: [provideTranslateService()] });
      const fixture = TestBed.createComponent(ThemeDetailComponent);
      fixture.componentRef.setInput('theme', { id: 1, name: 'Années 80', icon: null, total: 23, playable: 23, health: 'varied' } satisfies ThemeRow);
      fixture.componentRef.setInput('tracks', many);
      fixture.componentRef.setInput('page', page);
      fixture.componentRef.setInput('pageSize', 10);
      const changes: number[] = [];
      fixture.componentInstance.pageChange.subscribe(p => changes.push(p));
      fixture.detectChanges();
      return { fixture, el: fixture.nativeElement as HTMLElement, changes };
    }

    it('montre 10 morceaux par page et propose la page suivante', () => {
      const { el, changes } = renderMany();

      expect(el.querySelectorAll('[data-testid="theme-track"]')).toHaveLength(10);
      expect(el.querySelector('[data-testid="theme-page-label"]')?.textContent).toContain('admin.themes.range');
      expect(el.querySelector<HTMLButtonElement>('[data-testid="theme-page-prev"]')!.disabled).toBe(true);

      el.querySelector<HTMLButtonElement>('[data-testid="theme-page-next"]')!.click();
      expect(changes).toEqual([1]);
    });

    it('affiche la page demandée, la dernière avec le reste', () => {
      const { el } = renderMany(2);

      expect(el.querySelectorAll('[data-testid="theme-track"]')).toHaveLength(3);
      expect(el.querySelector<HTMLButtonElement>('[data-testid="theme-page-next"]')!.disabled).toBe(true);
    });

    it('ramène une page au-delà de la dernière à la dernière, et le dit à la page du thème', () => {
      const { fixture, el, changes } = renderMany(9);
      fixture.detectChanges();

      expect(el.querySelectorAll('[data-testid="theme-track"]')).toHaveLength(3);
      expect(changes).toContain(2);
    });

    it('garde la page de l\'adresse tant que les morceaux ne sont pas lus', () => {
      TestBed.configureTestingModule({ providers: [provideTranslateService()] });
      const fixture = TestBed.createComponent(ThemeDetailComponent);
      fixture.componentRef.setInput('theme', { id: 1, name: 'Années 80', icon: null, total: 0, playable: 0, health: 'unplayable' } satisfies ThemeRow);
      fixture.componentRef.setInput('tracks', []);
      fixture.componentRef.setInput('page', 1);
      fixture.componentRef.setInput('ready', false);
      fixture.componentRef.setInput('pageSize', 10);
      const changes: number[] = [];
      fixture.componentInstance.pageChange.subscribe(p => changes.push(p));
      fixture.detectChanges();
      expect(changes).toEqual([]);

      fixture.componentRef.setInput('tracks', many);
      fixture.componentRef.setInput('ready', true);
      fixture.detectChanges();

      expect(changes).toEqual([]);
      expect(fixture.nativeElement.querySelectorAll('[data-testid="theme-track"]')).toHaveLength(10);
    });

    it('repart de la première page quand on cherche dans le thème', () => {
      const { fixture, el, changes } = renderMany(1);
      const input = el.querySelector<HTMLInputElement>('[data-testid="theme-track-search"]')!;

      input.value = 'titre 1';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(changes).toContain(0);
    });

    it('n\'affiche pas de pagination pour une seule page', () => {
      const one = render();
      expect(one.el.querySelector('[data-testid="theme-pager"]')).toBeNull();
      expect(one.el.querySelector('app-page-size')).toBeNull();
    });

    it('dit le rang des morceaux montrés et propose les trois tailles, 25 par défaut', () => {
      const { el } = renderMany();
      expect(el.querySelector('[data-testid="theme-range"]')?.textContent).toContain('admin.themes.range');
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideTranslateService()] });
      const fixture = TestBed.createComponent(ThemeDetailComponent);
      fixture.componentRef.setInput('theme', { id: 1, name: 'Années 80', icon: null, total: 23, playable: 23, health: 'varied' } satisfies ThemeRow);
      fixture.componentRef.setInput('tracks', many);
      fixture.detectChanges();
      const html = fixture.nativeElement as HTMLElement;

      expect(html.querySelectorAll('[data-testid="theme-track"]')).toHaveLength(23);
      expect(html.querySelector('[data-testid="page-size-25"]')!.getAttribute('aria-pressed')).toBe('true');
      expect(html.querySelectorAll('app-page-size button')).toHaveLength(3);
    });

    it('un choix de taille est émis et repart de la première page', () => {
      const { el, fixture } = renderMany(1);
      const sizes: number[] = [];
      fixture.componentInstance.pageSizeChange.subscribe(v => sizes.push(v));
      const pages: number[] = [];
      fixture.componentInstance.pageChange.subscribe(v => pages.push(v));

      el.querySelector<HTMLButtonElement>('[data-testid="page-size-50"]')!.click();

      expect(sizes).toEqual([50]);
      expect(pages).toEqual([0]);
    });

    it('la recherche porte sur tous les morceaux, pas seulement la page courante', () => {
      const { fixture, el } = renderMany();
      const input = el.querySelector<HTMLInputElement>('[data-testid="theme-track-search"]')!;

      input.value = 'titre 23';
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      expect(el.querySelectorAll('[data-testid="theme-track"]')).toHaveLength(1);
    });

  });
});
