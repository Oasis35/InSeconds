import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { HintButtonComponent } from './hint-button.component';

describe('HintButtonComponent', () => {
  function render(inputs: { remaining?: number; levelOffered?: number; taken?: boolean; loading?: boolean } = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HintButtonComponent);
    fixture.componentRef.setInput('perChallenge', 2);
    fixture.componentRef.setInput('remaining', inputs.remaining ?? 2);
    fixture.componentRef.setInput('levelOffered', inputs.levelOffered ?? 1);
    fixture.componentRef.setInput('firstSeconds', 1);
    fixture.componentRef.setInput('taken', inputs.taken ?? false);
    fixture.componentRef.setInput('loading', inputs.loading ?? false);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, button: el.querySelector('button')!, badge: el.querySelector('[data-testid="hint-stock"]')! };
  }

  it("avant le premier seuil : grisé, rien à toucher, le badge dit à partir de quand", () => {
    const { button, badge } = render({ levelOffered: 0 });

    expect(button.getAttribute('data-testid')).toBe('hint-locked');
    expect(button.disabled).toBe(true);
    expect(badge.textContent).toContain('1');
    expect(badge.getAttribute('data-remaining')).toBe('2');
  });

  it("disponible : un toucher demande l'indice, le badge dit le stock du défi", () => {
    const { fixture, button, badge } = render({ levelOffered: 2, remaining: 2 });
    const taken = vi.fn();
    fixture.componentInstance.take.subscribe(taken);

    expect(button.getAttribute('data-testid')).toBe('hint-button');
    expect(button.disabled).toBe(false);
    expect(badge.textContent?.trim()).toBe('2');
    button.click();

    expect(taken).toHaveBeenCalledTimes(1);
  });

  it("le bouton disponible porte un nom accessible complet, et signale l'attente", () => {
    const { button } = render({ levelOffered: 3, loading: true });

    expect(button.getAttribute('aria-label')).toContain('daily.hint.take');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.disabled).toBe(true);
  });

  it("pris : l'ampoule est allumée, plus rien à demander, le badge garde le stock restant", () => {
    const { button, badge } = render({ taken: true, remaining: 1 });
    expect(button.getAttribute('aria-label')).toContain('daily.hint.given');

    expect(button.getAttribute('data-state')).toBe('taken');
    expect(button.disabled).toBe(true);
    expect(button.querySelector('svg')!.getAttribute('fill')).toBe('currentColor');
    expect(badge.textContent?.trim()).toBe('1');
  });

  it("stock vide : grisé, aucun bouton à toucher", () => {
    const { button, badge } = render({ remaining: 0 });

    expect(button.getAttribute('data-testid')).toBe('hint-exhausted');
    expect(button.disabled).toBe(true);
    expect(badge.getAttribute('data-remaining')).toBe('0');
  });

  it("un indice pris sur le morceau prime sur un stock vide (c'était le dernier)", () => {
    const { button } = render({ taken: true, remaining: 0 });

    expect(button.getAttribute('data-state')).toBe('taken');
  });
});
