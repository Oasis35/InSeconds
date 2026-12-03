import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { TomorrowReadiness } from '../../../domain/day-view';
import { TomorrowReadinessComponent } from './tomorrow-readiness.component';

describe('TomorrowReadinessComponent', () => {
  function render(value: TomorrowReadiness | null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(TomorrowReadinessComponent);
    fixture.componentRef.setInput('readiness', value);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const byTestId = (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return { element, byTestId };
  }

  it('rien tant que la lecture n\'est pas faite', () => {
    expect(render(null).byTestId('tomorrow-readiness')).toBeNull();
  });

  it('prêt : la marge, sans lien d\'action', () => {
    const { byTestId } = render({ kind: 'ready', margin: 35, requiredCount: 5 });

    expect(byTestId('tomorrow-readiness')!.getAttribute('data-kind')).toBe('ready');
    expect(byTestId('tomorrow-text')!.textContent).toContain('admin.dashboard.tomorrow.margin');
    expect(byTestId('tomorrow-actions')).toBeNull();
  });

  it('marge faible : les liens vers À valider et Morceaux', () => {
    const { byTestId } = render({ kind: 'low', margin: 3, requiredCount: 5 });

    expect(byTestId('tomorrow-link-candidates')!.getAttribute('href')).toBe('/admin/a-valider');
    expect(byTestId('tomorrow-link-pool')!.getAttribute('href')).toBe('/admin/catalogue');
  });

  it('insuffisant : le dit avec les effectifs et garde les liens', () => {
    const { byTestId } = render({ kind: 'insufficient', eligibleCount: 3, requiredCount: 5 });

    expect(byTestId('tomorrow-text')!.textContent).toContain('admin.dashboard.tomorrow.insufficient');
    expect(byTestId('tomorrow-link-candidates')).not.toBeNull();
  });

  it('génération en échec : un lien vers Système', () => {
    const { byTestId } = render({ kind: 'retrying', retryAt: null });

    expect(byTestId('tomorrow-text')!.textContent).toContain('admin.dashboard.tomorrow.failed');
    expect(byTestId('tomorrow-link-system')!.getAttribute('href')).toBe('/admin/systeme');
  });

  it('version du rail : sans fond de carte, le même contenu', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(TomorrowReadinessComponent);
    fixture.componentRef.setInput('readiness', { kind: 'low', margin: 3, requiredCount: 5 });
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();
    const section = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="tomorrow-readiness"]')!;

    expect(section.style.background).toBe('');
    expect(section.classList.contains('rounded-xl')).toBe(false);
    expect(section.querySelector('[data-testid="tomorrow-link-candidates"]')).not.toBeNull();
  });
});
