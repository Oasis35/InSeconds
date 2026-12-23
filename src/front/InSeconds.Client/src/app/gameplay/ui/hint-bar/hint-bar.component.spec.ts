import { TestBed } from '@angular/core/testing';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import { RoundHint } from '../../domain/hint';
import { HintBarComponent } from './hint-bar.component';

describe('HintBarComponent', () => {
  const DECADE: RoundHint = { level: 1, facts: [{ kind: 'decade', value: '1990' }] };
  const ALL: RoundHint = {
    level: 4,
    facts: [{ kind: 'decade', value: '1990' }, { kind: 'artist_initials', value: 'D. P.' }, { kind: 'title_initials', value: 'G. L.' }],
  };

  function render(inputs: { remaining?: number; levelOffered?: number; hint?: RoundHint | null; loading?: boolean; error?: 'locked' | 'error' | null } = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HintBarComponent);
    fixture.componentRef.setInput('perChallenge', 2);
    fixture.componentRef.setInput('remaining', inputs.remaining ?? 2);
    fixture.componentRef.setInput('levelOffered', inputs.levelOffered ?? 1);
    fixture.componentRef.setInput('firstSeconds', 1);
    fixture.componentRef.setInput('hint', inputs.hint ?? null);
    fixture.componentRef.setInput('loading', inputs.loading ?? false);
    fixture.componentRef.setInput('error', inputs.error ?? null);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, stock: () => el.querySelector<HTMLElement>('[data-testid="hint-stock"]')! };
  }

  it("avant le premier seuil : « Indice dès… » grisé, aucun bouton, le stock dit deux", () => {
    const { el, stock } = render({ levelOffered: 0 });

    expect(el.querySelector('[data-testid="hint-locked"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="hint-button"]')).toBeNull();
    expect(stock().getAttribute('data-remaining')).toBe('2');
    expect(stock().textContent!.trim()).toBe('gameplay.hint.left');
  });

  it("disponible : un bouton qui nomme le niveau que l'écoute ouvre, et un clic demande l'indice", () => {
    const { fixture, el } = render({ levelOffered: 2 });
    const taken = vi.fn();
    fixture.componentInstance.take.subscribe(taken);

    const button = el.querySelector<HTMLButtonElement>('[data-testid="hint-button"]')!;
    expect(button.textContent).toContain('gameplay.hint.level.2');
    button.click();

    expect(taken).toHaveBeenCalledTimes(1);
  });

  it("un pays est écrit par son nom, pas par son code", () => {
    const { fixture, el } = render({ hint: { level: 2, facts: [{ kind: 'country', value: 'SE' }] } });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', { gameplay: { hint: { fact: { country: 'Pays : {{ value }}' } } } });
    translate.use('fr');
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="hint-fact"]')!.textContent!.trim()).toBe('Pays : Suède');
  });

  it('le bouton est désactivé pendant la demande', () => {
    const { el } = render({ loading: true });

    expect(el.querySelector<HTMLButtonElement>('[data-testid="hint-button"]')!.disabled).toBe(true);
  });

  it("pris : le texte de l'indice remplace le bouton, le stock baisse", () => {
    const { el, stock } = render({ hint: DECADE, remaining: 1 });

    expect(el.querySelector('[data-testid="hint-button"]')).toBeNull();
    expect(el.querySelector('[data-testid="hint-taken"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="hint-fact"]')).toHaveLength(1);
    expect(stock().getAttribute('data-remaining')).toBe('1');
    expect(stock().textContent!.trim()).toBe('gameplay.hint.leftOne');
  });

  it("le niveau 4 montre les trois indices, dans l'ordre", () => {
    const { el } = render({ hint: ALL, remaining: 1 });

    expect(Array.from(el.querySelectorAll('[data-testid="hint-fact"]')).map(f => f.getAttribute('data-kind'))).toEqual([
      'decade', 'artist_initials', 'title_initials',
    ]);
  });

  it("le bouton porte un nom accessible complet (« Prendre l'indice : … »), et signale l'attente", () => {
    const { el } = render({ levelOffered: 3, loading: true });

    const button = el.querySelector<HTMLButtonElement>('[data-testid="hint-button"]')!;
    expect(button.getAttribute('aria-label')).toContain('gameplay.hint.take');
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  it("une demande refusée se dit sous la rangée, sans changer l'état du bouton", () => {
    const locked = render({ error: 'locked' });
    expect(locked.el.querySelector('[data-testid="hint-error"]')!.getAttribute('data-error')).toBe('locked');
    expect(locked.el.querySelector('[data-testid="hint-button"]')).not.toBeNull();
  });

  it("aucun message d'erreur quand tout va bien", () => {
    expect(render().el.querySelector('[data-testid="hint-error"]')).toBeNull();
  });

  it("stock vide : « plus d'indice », grisé, le compteur est masqué", () => {
    const { el, stock } = render({ remaining: 0 });

    expect(el.querySelector('[data-testid="hint-exhausted"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="hint-button"]')).toBeNull();
    expect(stock().hidden).toBe(true);
  });

  it("un indice déjà pris reste affiché même quand le stock est vide (c'est le dernier)", () => {
    const { el } = render({ hint: DECADE, remaining: 0 });

    expect(el.querySelector('[data-testid="hint-taken"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="hint-exhausted"]')).toBeNull();
  });

  it("le stock se lit en texte dans la rangée (une zone live), sans étiquette en double", () => {
    const { el } = render({ remaining: 1 });

    const stock = el.querySelector('[data-testid="hint-stock"]')!;
    expect(stock.getAttribute('aria-label')).toBeNull();
    expect(stock.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it("la pastille de l'indice disponible nomme le niveau que l'écoute ouvre", () => {
    const { el } = render({ levelOffered: 2 });

    expect(el.querySelector('[data-testid="hint-button"]')!.textContent).toContain('gameplay.hint.level.2');
  });
});
