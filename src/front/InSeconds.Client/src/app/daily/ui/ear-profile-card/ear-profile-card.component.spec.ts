import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { EAR_PROFILE } from '../../data-access/testing/fake-daily-api';
import { EarProfileCardComponent } from './ear-profile-card.component';

describe('EarProfileCardComponent', () => {
  // Les chiffres se lisent à leur place finale.
  const flag = globalThis.window as { __disableAnimations?: boolean };
  beforeEach(() => (flag.__disableAnimations = true));
  afterEach(() => delete flag.__disableAnimations);

  function render(profile = EAR_PROFILE()) {
    TestBed.configureTestingModule({ imports: [EarProfileCardComponent], providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(EarProfileCardComponent);
    fixture.componentRef.setInput('profile', profile);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('mène à la page du profil, avec sa moyenne, sa tendance et sa courbe', () => {
    const el = render();

    expect(el.querySelector('[data-testid="ear-profile-card"]')?.getAttribute('href')).toBe('/history/daily/profil');
    expect(el.querySelector('[data-testid="ear-profile-card-average"]')?.textContent?.replace(/\s/g, '')).toBe('2000');
    expect(el.querySelector('[data-testid="ear-profile-card-trend"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="ear-profile-chart"]')).not.toBeNull();
  });

  it('montre trois ronds, dont la part trouvée au premier palier en anneau', () => {
    const el = render();

    expect(el.querySelectorAll('app-stat-ring')).toHaveLength(3);
    expect(el.querySelector<HTMLElement>('[data-testid="ear-profile-card-first-step"] [data-testid="stat-ring"]')?.style.getPropertyValue('--ratio')).toBe('10%');
  });

  it('sans tendance, pas de ligne de tendance', () => {
    const el = render(EAR_PROFILE({ trendPercent: null }));

    expect(el.querySelector('[data-testid="ear-profile-card-trend"]')).toBeNull();
  });
});
