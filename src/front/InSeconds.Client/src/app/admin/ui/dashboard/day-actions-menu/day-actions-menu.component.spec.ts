import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DayActionsMenuComponent } from './day-actions-menu.component';

describe('DayActionsMenuComponent', () => {
  function render(inputs: Partial<{ canRecompute: boolean; recomputing: boolean; recomputingAll: boolean }> = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DayActionsMenuComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const recompute = vi.fn();
    const recomputeAll = vi.fn();
    fixture.componentInstance.recompute.subscribe(recompute);
    fixture.componentInstance.recomputeAll.subscribe(recomputeAll);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const byTestId = (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const click = (id: string) => { byTestId(id)!.click(); fixture.detectChanges(); };
    return { fixture, element, byTestId, click, recompute, recomputeAll };
  }

  it('fermé : un seul bouton « ⋯ » ; il ouvre le menu et le referme', () => {
    const { byTestId, click } = render({ canRecompute: true });

    expect(byTestId('day-actions-menu')).toBeNull();
    expect(byTestId('day-actions-toggle')!.getAttribute('aria-expanded')).toBe('false');
    click('day-actions-toggle');
    expect(byTestId('day-actions-menu')).not.toBeNull();
    expect(byTestId('day-actions-toggle')!.getAttribute('aria-expanded')).toBe('true');
    click('day-actions-toggle');
    expect(byTestId('day-actions-menu')).toBeNull();
  });

  it('un jour qui n\'est pas figé : « Recalculer ce jour » est grisé avec sa raison, « Tout recalculer » reste permis', () => {
    const { byTestId, click } = render({ canRecompute: false });
    click('day-actions-toggle');

    expect((byTestId('recompute-link') as HTMLButtonElement).disabled).toBe(true);
    expect(byTestId('recompute-disabled-reason')).not.toBeNull();
    expect((byTestId('recompute-all-link') as HTMLButtonElement).disabled).toBe(false);
  });

  it('« Recalculer ce jour » demande confirmation, « Annuler » ne lance rien, « Oui » lance une fois et referme le menu', () => {
    const { byTestId, click, recompute } = render({ canRecompute: true });
    click('day-actions-toggle');
    click('recompute-link');
    expect(byTestId('recompute-confirm')).not.toBeNull();
    expect(recompute).not.toHaveBeenCalled();

    click('recompute-no');
    expect(byTestId('recompute-confirm')).toBeNull();
    expect(recompute).not.toHaveBeenCalled();

    click('recompute-link');
    click('recompute-yes');
    expect(recompute).toHaveBeenCalledTimes(1);
    expect(byTestId('day-actions-menu')).toBeNull();
  });

  it('« Tout recalculer » : confirmation, puis un seul lancement', () => {
    const { byTestId, click, recomputeAll, recompute } = render({ canRecompute: true });
    click('day-actions-toggle');
    click('recompute-all-link');
    expect(byTestId('recompute-all-confirm')).not.toBeNull();
    expect(recomputeAll).not.toHaveBeenCalled();

    click('recompute-all-yes');
    expect(recomputeAll).toHaveBeenCalledTimes(1);
    expect(recompute).not.toHaveBeenCalled();
  });

  it('pendant un recalcul, les deux entrées sont grisées', () => {
    const { byTestId, click } = render({ canRecompute: true, recomputingAll: true });
    click('day-actions-toggle');

    expect((byTestId('recompute-link') as HTMLButtonElement).disabled).toBe(true);
    expect((byTestId('recompute-all-link') as HTMLButtonElement).disabled).toBe(true);
  });

  it('un clic ailleurs referme le menu et sa confirmation', () => {
    const { fixture, byTestId, click } = render({ canRecompute: true });
    click('day-actions-toggle');
    click('recompute-link');

    document.body.click();
    fixture.detectChanges();

    expect(byTestId('day-actions-menu')).toBeNull();
  });
});
