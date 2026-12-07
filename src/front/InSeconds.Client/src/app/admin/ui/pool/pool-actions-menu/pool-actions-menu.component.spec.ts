import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ForceBlock } from '../../../domain/forced-tracks';
import { PoolActionsMenuComponent } from './pool-actions-menu.component';

describe('PoolActionsMenuComponent', () => {
  function render(inputs: { count?: number; hasUsedTrack?: boolean; rechecking?: boolean; forceAvailable?: boolean; forceBlock?: ForceBlock | null } = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolActionsMenuComponent);
    fixture.componentRef.setInput('count', inputs.count ?? 2);
    fixture.componentRef.setInput('hasUsedTrack', inputs.hasUsedTrack ?? false);
    fixture.componentRef.setInput('rechecking', inputs.rechecking ?? false);
    fixture.componentRef.setInput('forceAvailable', inputs.forceAvailable ?? false);
    fixture.componentRef.setInput('forceBlock', inputs.forceBlock ?? null);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const trigger = () => element.querySelector<HTMLButtonElement>('[data-testid="actions-menu"]')!;
    const open = () => { trigger().click(); fixture.detectChanges(); };
    const item = (testId: string) => document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!;
    return { fixture, component: fixture.componentInstance, element, trigger, open, item };
  }

  it("est grisé tant que rien n'est coché", () => {
    expect(render({ count: 0 }).trigger().disabled).toBe(true);
  });

  it('dit le nombre de morceaux cochés', () => {
    const { trigger } = render({ count: 3 });
    expect(trigger().disabled).toBe(false);
    expect(trigger().textContent).toContain('admin.pool.actionsMenu.button');
  });

  it("reste fermé à l'arrivée, s'ouvre au clic et se referme sur Échap", () => {
    const { fixture, element, open } = render();
    expect(document.querySelector('[data-testid="actions-menu-panel"]')).toBeNull();

    open();
    expect(document.querySelector('[data-testid="actions-menu-panel"]')).not.toBeNull();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="actions-menu-panel"]')).toBeNull();
  });

  it('émet les trois actions groupées et se referme à chaque choix', () => {
    const { fixture, component, element, open, item } = render();
    const deselect = vi.fn(), recheck = vi.fn(), remove = vi.fn();
    component.deselectAll.subscribe(deselect);
    component.recheck.subscribe(recheck);
    component.delete.subscribe(remove);

    for (const id of ['deselect-all', 'recheck-selection', 'delete-selection']) {
      open();
      item(id).click();
      fixture.detectChanges();
      expect(document.querySelector('[data-testid="actions-menu-panel"]')).toBeNull();
    }

    expect([deselect, recheck, remove].map(spy => spy.mock.calls.length)).toEqual([1, 1, 1]);
  });

  it("se referme quand plus rien n'est coché, et ne se rouvre pas au cochage suivant", () => {
    const { fixture, open } = render();
    open();
    expect(document.querySelector('[data-testid="actions-menu-panel"]')).not.toBeNull();

    fixture.componentRef.setInput('count', 0);
    fixture.detectChanges();
    fixture.componentRef.setInput('count', 1);
    fixture.detectChanges();

    expect(document.querySelector('[data-testid="actions-menu-panel"]')).toBeNull();
  });

  it('rend le focus au bouton quand Échap le referme', () => {
    const { fixture, trigger, open } = render();
    open();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(document.activeElement).toBe(trigger());
  });

  it('grise « Supprimer » avec sa raison écrite si la sélection contient un morceau joué', () => {
    const { element, open, item } = render({ hasUsedTrack: true });
    open();

    expect(item('delete-selection').disabled).toBe(true);
    expect(document.querySelector('[data-testid="delete-hint"]')?.textContent).toContain('admin.pool.deleteUsedSelection');
  });

  it('grise « Revérifier » pendant le contrôle', () => {
    const { open, item } = render({ rechecking: true });
    open();

    expect(item('recheck-selection').disabled).toBe(true);
  });

  it("« Imposer pour demain » : absent tant que l'API ne l'a pas dit", () => {
    const { element, open } = render();
    open();

    expect(document.querySelector('[data-testid="force-selection"]')).toBeNull();
  });

  it('« Imposer pour demain » : émis une fois permis', () => {
    const { component, open, item } = render({ forceAvailable: true });
    const force = vi.fn();
    component.force.subscribe(force);
    open();
    item('force-selection').click();
    expect(force).toHaveBeenCalledTimes(1);
  });

  it('grise « Imposer pour demain » avec sa raison écrite', () => {
    const { element, open, item } = render({ forceAvailable: true, forceBlock: 'notDrawable' });
    open();

    expect(item('force-selection').disabled).toBe(true);
    expect(document.querySelector('[data-testid="force-hint"]')?.textContent).toContain('admin.pool.forced.blocked.notDrawable');
  });
});
