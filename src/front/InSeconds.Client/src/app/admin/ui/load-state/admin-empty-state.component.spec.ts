import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AdminEmptyStateComponent } from './admin-empty-state.component';

describe('AdminEmptyStateComponent', () => {
  function render(actionKey: string | null) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(AdminEmptyStateComponent);
    fixture.componentRef.setInput('messageKey', 'admin.players.empty');
    fixture.componentRef.setInput('actionKey', actionKey);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('dit ce qui manque, sans bouton quand il n\'y a pas de sortie', () => {
    const { element } = render(null);
    expect(element.querySelector('[role="status"]')?.textContent).toContain('admin.players.empty');
    expect(element.querySelector('[data-testid="admin-empty-action"]')).toBeNull();
  });

  it('émet « action » quand le bouton de sortie est cliqué', () => {
    const { fixture, element } = render('admin.common.clearFilters');
    const acted = vi.fn();
    fixture.componentInstance.action.subscribe(acted);

    (element.querySelector('[data-testid="admin-empty-action"]') as HTMLButtonElement).click();

    expect(acted).toHaveBeenCalledTimes(1);
  });
});
