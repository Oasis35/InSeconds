import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { AudienceFigures } from '../../../domain/stats';
import { AudienceFiguresComponent } from './audience-figures.component';

describe('AudienceFiguresComponent', () => {
  const current: AudienceFigures = { playersPerDay: 19.3, regulars: 16, stayed: 11, stayedEligible: 196 };

  function render(previous: AudienceFigures | null) {
    TestBed.configureTestingModule({ imports: [AudienceFiguresComponent], providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', { admin: { audience: {
      perDay: 'par jour', regulars: 'habitués', stayed: 'restés, sur {{ total }}', gap: '{{ gap }}', gapNone: 'pareil', stayedBefore: '{{ stayed }} sur {{ total }} avant',
    } } });
    translate.use('fr');
    const fixture = TestBed.createComponent(AudienceFiguresComponent);
    fixture.componentRef.setInput('current', current);
    fixture.componentRef.setInput('previous', previous);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const texts = (element: HTMLElement, id: string) =>
    Array.from(element.querySelectorAll(`[data-testid="figure-${id}"] p`)).map(p => p.textContent);

  it('trois chiffres, avec les écarts et ce que valaient les restés avant', () => {
    const element = render({ playersPerDay: 17.1, regulars: 18, stayed: 3, stayedEligible: 40 });

    expect(texts(element, 'per-day')).toEqual(['19,3', 'par jour', '+2,2']);
    expect(texts(element, 'regulars')).toEqual(['16', 'habitués', '-2']);
    expect(texts(element, 'stayed')).toEqual(['11', 'restés, sur 196', '3 sur 40 avant']);
  });

  it('un écart nul se dit, il ne disparaît pas', () => {
    expect(texts(render({ ...current }), 'regulars')).toEqual(['16', 'habitués', 'pareil']);
  });

  it("sans période d'avant, aucune comparaison", () => {
    const element = render(null);

    expect(element.querySelector('[data-testid="figure-before"]')).toBeNull();
    expect(element.textContent).not.toContain('admin.audience.beforeDefinition');
  });

  it('les définitions sont écrites, pas en infobulle', () => {
    const element = render(current);
    const definitions = element.querySelector('[data-testid="figure-definitions"]')?.textContent;

    expect(definitions).toContain('admin.audience.definitions');
    expect(definitions).toContain('admin.audience.beforeDefinition');
    expect(element.querySelector('[title]')).toBeNull();
  });
});
