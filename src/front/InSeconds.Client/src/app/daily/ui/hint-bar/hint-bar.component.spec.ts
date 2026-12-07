import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DailyHint } from '../../domain/hint';
import { HintBarComponent } from './hint-bar.component';

describe('HintBarComponent', () => {
  const DECADE: DailyHint = { level: 1, facts: [{ kind: 'decade', value: '1990' }] };
  const ALL: DailyHint = {
    level: 4,
    facts: [{ kind: 'decade', value: '1990' }, { kind: 'artist_initials', value: 'D. P.' }, { kind: 'title_initials', value: 'G. L.' }],
  };

  function render(inputs: { hint?: DailyHint | null; error?: 'locked' | 'error' | null } = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HintBarComponent);
    fixture.componentRef.setInput('hint', inputs.hint ?? null);
    fixture.componentRef.setInput('error', inputs.error ?? null);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it("sans indice pris ni erreur : rien n'est affiché et la rangée ne prend pas de marge", () => {
    const { el } = render();

    expect(el.querySelector('[data-testid="hint-taken"]')).toBeNull();
    expect(el.querySelector('[data-testid="hint-error"]')).toBeNull();
    expect(el.classList.contains('mb-0')).toBe(true);
  });

  it("pris : une pastille porte le texte de l'indice", () => {
    const { el } = render({ hint: DECADE });

    expect(el.querySelector('[data-testid="hint-taken"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="hint-fact"]')).toHaveLength(1);
    expect(el.classList.contains('mb-0')).toBe(false);
  });

  it("le niveau 4 montre les trois indices, dans l'ordre", () => {
    const { el } = render({ hint: ALL });

    expect(Array.from(el.querySelectorAll('[data-testid="hint-fact"]')).map(f => f.getAttribute('data-kind'))).toEqual([
      'decade', 'artist_initials', 'title_initials',
    ]);
  });

  it("une demande refusée (pas encore d'indice) se dit sous la pastille", () => {
    const { el } = render({ error: 'locked' });

    expect(el.querySelector('[data-testid="hint-error"]')!.getAttribute('data-error')).toBe('locked');
  });

  it("un échec d'envoi se dit aussi", () => {
    const { el } = render({ error: 'error' });

    expect(el.querySelector('[data-testid="hint-error"]')!.getAttribute('data-error')).toBe('error');
  });
});
