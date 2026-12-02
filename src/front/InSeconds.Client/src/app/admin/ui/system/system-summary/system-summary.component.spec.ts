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

  it('dit l\'API et la sauvegarde, rien d\'autre (les alertes sont sur l\'entrée Système du rail)', () => {
    const { byTestId } = render({ latencyMs: 42, backup: 'ok', backupAt: '2026-11-04T03:00:00Z' });

    expect(byTestId('summary-api')?.textContent).toContain('admin.system.latency');
    expect(byTestId('summary-backup')?.textContent).not.toContain('admin.system.noBackup');
    expect(byTestId('summary-catalogue')).toBeNull();
    expect(byTestId('summary-alerts')).toBeNull();
  });

  it('API injoignable et sauvegarde jamais faite : le dit, en rouge pour l\'API', () => {
    const { byTestId } = render({ apiDown: true });

    expect(byTestId('summary-api')?.textContent).toContain('admin.system.apiDown');
    expect(byTestId('summary-backup')?.textContent).toContain('admin.system.noBackup');
  });

  it('sauvegarde attendue et jamais réussie : « jamais réussie », en rouge', () => {
    const { byTestId } = render({ backup: 'none', backupExpected: true });

    expect(byTestId('summary-backup')?.textContent).toContain('admin.system.neverBackedUp');
    expect(byTestId('summary-backup')?.textContent).toContain('✗');
  });
});
