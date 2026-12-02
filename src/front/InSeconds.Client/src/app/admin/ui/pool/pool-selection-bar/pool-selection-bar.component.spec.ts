import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PoolSelectionBarComponent } from './pool-selection-bar.component';

describe('PoolSelectionBarComponent', () => {
  function render(inputs: { count?: number; hasUsedTrack?: boolean; rechecking?: boolean } = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolSelectionBarComponent);
    fixture.componentRef.setInput('count', inputs.count ?? 2);
    fixture.componentRef.setInput('hasUsedTrack', inputs.hasUsedTrack ?? false);
    fixture.componentRef.setInput('rechecking', inputs.rechecking ?? false);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const button = (testId: string) => element.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!;
    return { fixture, component: fixture.componentInstance, element, button };
  }

  it('émet les trois actions groupées', () => {
    const { component, button } = render();
    const deselect = vi.fn(), recheck = vi.fn(), remove = vi.fn();
    component.deselectAll.subscribe(deselect);
    component.recheck.subscribe(recheck);
    component.delete.subscribe(remove);

    button('deselect-all').click();
    button('recheck-selection').click();
    button('delete-selection').click();

    expect([deselect, recheck, remove].map(spy => spy.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it('grise « Supprimer » avec sa raison écrite si la sélection contient un morceau joué', () => {
    const { element, button } = render({ hasUsedTrack: true });

    expect(button('delete-selection').disabled).toBe(true);
    expect(element.querySelector('[data-testid="delete-hint"]')?.textContent).toContain('admin.pool.deleteUsedSelection');
  });

  it('grise « Revérifier » pendant le contrôle', () => {
    expect(render({ rechecking: true }).button('recheck-selection').disabled).toBe(true);
  });
});
