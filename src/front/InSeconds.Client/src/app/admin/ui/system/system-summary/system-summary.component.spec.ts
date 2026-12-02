import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SystemSummaryComponent } from './system-summary.component';

describe('SystemSummaryComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(SystemSummaryComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { element, byTestId: (id: string) => element.querySelector(`[data-testid="${id}"]`) as HTMLElement | null };
  }

  it('renvoie à la page Système', () => {
    expect(render().byTestId('system-summary')?.getAttribute('href')).toBe('/admin/systeme');
  });

  it('dit l\'API, la sauvegarde, le catalogue sans extrait et les alertes', () => {
    const { byTestId } = render({ latencyMs: 42, backup: 'ok', backupAt: '2026-11-04T03:00:00Z', missingPreviews: 3, alerts: 2 });

    expect(byTestId('summary-api')?.textContent).toContain('admin.system.latency');
    expect(byTestId('summary-backup')?.textContent).not.toContain('admin.system.noBackup');
    expect(byTestId('summary-catalogue')?.textContent).toContain('3');
    expect(byTestId('summary-alerts')?.textContent).toContain('2');
  });

  it('API injoignable et sauvegarde jamais faite : le dit, en rouge pour l\'API', () => {
    const { byTestId } = render({ apiDown: true });

    expect(byTestId('summary-api')?.textContent).toContain('admin.system.apiDown');
    expect(byTestId('summary-backup')?.textContent).toContain('admin.system.noBackup');
  });

  it('rien sur le catalogue tant qu\'il n\'est pas lu ; zéro extrait manquant montré', () => {
    expect(render().byTestId('summary-catalogue')).toBeNull();
    TestBed.resetTestingModule();
    expect(render({ missingPreviews: 0 }).byTestId('summary-catalogue')?.textContent).toContain('0');
  });

  it('sauvegarde attendue et jamais réussie : « jamais réussie », en rouge', () => {
    const { byTestId } = render({ backup: 'none', backupExpected: true });

    expect(byTestId('summary-backup')?.textContent).toContain('admin.system.neverBackedUp');
    expect(byTestId('summary-backup')?.textContent).toContain('✗');
  });
});
